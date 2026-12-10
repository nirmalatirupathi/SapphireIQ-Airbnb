import asyncio
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
import threading

from fastapi.testclient import TestClient
from langchain_core.messages import BaseMessage, HumanMessage
from sqlalchemy import func, select

from app.core.config import Settings
from app.main import create_app
from app.services.llm import ProviderError
from app.tools.models import BusinessTask, ToolExecutionRecord
from app.workflows.models import AutomationRunRecord, DecisionRecord


class TestProvider:
    name = "test"

    async def generate(self, messages: Sequence[BaseMessage]) -> str:
        current = next(
            item.content for item in reversed(messages) if isinstance(item, HumanMessage)
        )
        return f"Recommendation for: {current}"


def make_client() -> TestClient:
    return TestClient(
        create_app(Settings(database_url="sqlite:///:memory:"), TestProvider())
    )


def test_business_research_runs_four_agents_and_persists_decision() -> None:
    with make_client() as client:
        response = client.post(
            "/api/workflows/runs",
            json={
                "workflow_type": "business_research",
                "objective": "Evaluate expansion into a new market",
            },
        )
        decisions = client.get("/api/decisions")
        history = client.get("/api/workflows/runs")

    assert response.status_code == 201
    run = response.json()
    assert run["status"] == "completed"
    assert [step["step_key"] for step in run["steps"]] == [
        "planning",
        "research",
        "analysis",
        "decision",
    ]
    assert run["result"]["recommendation"]["confidence"] == "low"
    assert len(run["result"]["recommendation"]["alternatives"]) == 2
    assert decisions.status_code == 200
    assert decisions.json()[0]["workflow_run_id"] == run["id"]
    assert history.status_code == 200
    persisted_run = next(item for item in history.json() if item["id"] == run["id"])
    assert [step["step_key"] for step in persisted_run["steps"]] == [
        "planning",
        "research",
        "analysis",
        "decision",
    ]


def test_task_workflow_waits_for_approval_before_mutation() -> None:
    with make_client() as client:
        submitted = client.post(
            "/api/workflows/runs",
            json={
                "workflow_type": "task_planning_execution",
                "objective": "Prepare a launch-readiness review",
                "task_title": "Launch-readiness review",
                "task_description": "Review launch blockers and document owners.",
            },
        )
        assert submitted.status_code == 202
        run = submitted.json()
        assert run["status"] == "awaiting_approval"

        with client.app.state.session_factory() as session:
            assert session.scalar(select(func.count()).select_from(BusinessTask)) == 0

        approved = client.post(
            f"/api/workflows/runs/{run['id']}/approval",
            json={"decision": "approve", "note": "Reviewed by the owner."},
        )
        assert approved.status_code == 200
        result = approved.json()
        assert result["status"] == "completed"
        assert result["approved_by"] == "local-development"
        assert result["result"]["task_execution"]["task"]["title"] == "Launch-readiness review"
        assert any(step["step_key"] == "task_execution" for step in result["steps"])

        with client.app.state.session_factory() as session:
            assert session.scalar(select(func.count()).select_from(BusinessTask)) == 1


def test_rejected_task_workflow_does_not_mutate_database() -> None:
    with make_client() as client:
        submitted = client.post(
            "/api/workflows/runs",
            json={
                "workflow_type": "task_planning_execution",
                "objective": "Create a compliance review task",
                "task_title": "Compliance review",
            },
        )
        run_id = submitted.json()["id"]
        rejected = client.post(
            f"/api/workflows/runs/{run_id}/approval",
            json={"decision": "reject", "note": "Needs revision."},
        )

        assert rejected.status_code == 200
        assert rejected.json()["status"] == "rejected"
        with client.app.state.session_factory() as session:
            assert session.scalar(select(func.count()).select_from(BusinessTask)) == 0


def test_direct_tool_mutation_is_pending_until_explicit_approval() -> None:
    with make_client() as client:
        pending = client.post(
            "/api/tools/enterprise_task/execute",
            json={
                "input": {
                    "action": "create",
                    "title": "Approval-gated task",
                    "description": "Should not exist until approved.",
                }
            },
        )
        assert pending.status_code == 202
        assert pending.json()["status"] == "pending_approval"
        with client.app.state.session_factory() as session:
            assert session.scalar(select(func.count()).select_from(BusinessTask)) == 0

        approved = client.post(
            f"/api/tools/executions/{pending.json()['id']}/approval",
            json={"decision": "approve"},
        )
        assert approved.status_code == 200
        assert approved.json()["status"] == "success"
        with client.app.state.session_factory() as session:
            assert session.scalar(select(func.count()).select_from(BusinessTask)) == 1
            execution = session.get(ToolExecutionRecord, pending.json()["id"])
            assert execution.approved_by == "local-development"
        duplicate_approval = client.post(
            f"/api/tools/executions/{pending.json()['id']}/approval",
            json={"decision": "approve"},
        )
        assert duplicate_approval.status_code == 409


def test_chat_cannot_bypass_human_approval_for_task_creation() -> None:
    with make_client() as client:
        response = client.post(
            "/api/chat",
            json={"message": "Create a task called Review migration plan"},
        )
        assert response.status_code == 200
        execution = response.json()["tool_executions"][0]
        assert execution["status"] == "pending_approval"
        with client.app.state.session_factory() as session:
            assert session.scalar(select(func.count()).select_from(BusinessTask)) == 0


def test_failed_workflow_can_be_retried_and_idempotency_is_enforced() -> None:
    class FailOnceProvider:
        name = "retry-test"

        def __init__(self) -> None:
            self.calls = 0

        async def generate(self, messages: Sequence[BaseMessage]) -> str:
            self.calls += 1
            if self.calls <= 2:
                raise ProviderError("Temporary provider failure.")
            current = next(
                item.content for item in reversed(messages) if isinstance(item, HumanMessage)
            )
            return f"Recovered recommendation for: {current}"

    provider = FailOnceProvider()
    with TestClient(
        create_app(Settings(database_url="sqlite:///:memory:"), provider)
    ) as client:
        payload = {
            "workflow_type": "business_research",
            "objective": "Retry a temporarily failed workflow",
            "idempotency_key": "workflow-retry-once",
        }
        first = client.post("/api/workflows/runs", json=payload)
        assert first.status_code == 201
        assert first.json()["status"] == "failed"

        retried = client.post(f"/api/workflows/runs/{first.json()['id']}/retry")
        assert retried.status_code == 200
        assert retried.json()["status"] == "completed"
        assert provider.calls == 3

        replay = client.post("/api/workflows/runs", json=payload)
        assert replay.status_code == 201
        assert replay.json()["id"] == first.json()["id"]
        conflict = client.post(
            "/api/workflows/runs",
            json={
                **payload,
                "objective": "Use the same key with a different objective",
            },
        )
        assert conflict.status_code == 409
        decisions = client.get("/api/decisions")
        assert decisions.status_code == 200
        assert sum(
            decision["workflow_run_id"] == first.json()["id"]
            for decision in decisions.json()
        ) == 1


def test_restart_marks_running_work_interrupted_then_retry_persists_decision(
    tmp_path,
) -> None:
    settings = Settings(
        database_url=f"sqlite:///{(tmp_path / 'restart-recovery.db').as_posix()}"
    )
    run_id = "restart-recovery-run"
    first_app = create_app(settings, TestProvider())
    with TestClient(first_app):
        with first_app.state.session_factory() as session:
            session.add(
                AutomationRunRecord(
                    id=run_id,
                    workflow_type="business_research",
                    definition_version=1,
                    definition_snapshot={
                        "id": "business_research",
                        "steps": ["planning", "research", "analysis", "decision"],
                        "mutation": False,
                    },
                    objective="Recover a workflow after application restart",
                    status="running",
                    request_hash="restart-recovery-hash",
                    state_data={},
                    created_by="restart-test",
                )
            )
            session.commit()

    second_app = create_app(settings, TestProvider())
    with TestClient(second_app) as client:
        interrupted = client.get(f"/api/workflows/runs/{run_id}")
        assert interrupted.status_code == 200
        assert interrupted.json()["status"] == "interrupted"
        retried = client.post(f"/api/workflows/runs/{run_id}/retry")
        assert retried.status_code == 200
        assert retried.json()["status"] == "completed"
        assert client.get("/api/decisions").json()[0]["workflow_run_id"] == run_id


def test_ten_concurrent_workflows_respect_configured_per_process_limit() -> None:
    class ConcurrentProvider:
        name = "concurrency-test"

        def __init__(self) -> None:
            self.active = 0
            self.maximum = 0
            self.lock = threading.Lock()

        async def generate(self, messages: Sequence[BaseMessage]) -> str:
            with self.lock:
                self.active += 1
                self.maximum = max(self.maximum, self.active)
            try:
                await asyncio.sleep(0.03)
                return "Concurrency probe recommendation"
            finally:
                with self.lock:
                    self.active -= 1

    provider = ConcurrentProvider()
    settings = Settings(
        database_url="sqlite:///:memory:",
        workflow_max_concurrency=10,
        workflow_timeout_seconds=10,
    )
    with TestClient(create_app(settings, provider)) as client:
        with ThreadPoolExecutor(max_workers=10) as pool:
            futures = [
                pool.submit(
                    client.post,
                    "/api/workflows/runs",
                    json={
                        "workflow_type": "business_research",
                        "objective": f"Concurrent workflow request number {index}",
                    },
                )
                for index in range(10)
            ]
            responses = [future.result(timeout=30) for future in futures]

    assert all(response.status_code == 201 for response in responses)
    assert all(response.json()["status"] == "completed" for response in responses)
    assert 1 < provider.maximum <= 10


def test_workflow_timeout_is_persisted_as_a_failed_run() -> None:
    class SlowProvider:
        name = "timeout-test"

        async def generate(self, messages: Sequence[BaseMessage]) -> str:
            await asyncio.sleep(1.2)
            return "This response should not be reached."

    settings = Settings(
        database_url="sqlite:///:memory:",
        workflow_timeout_seconds=1,
    )
    with TestClient(create_app(settings, SlowProvider())) as client:
        response = client.post(
            "/api/workflows/runs",
            json={
                "workflow_type": "business_research",
                "objective": "Validate workflow timeout behavior",
            },
        )

    assert response.status_code == 201
    assert response.json()["status"] == "failed"
    assert response.json()["error"] == (
        "Workflow execution failed; inspect step logs for details."
    )


def test_active_workflow_cancellation_stops_agent_execution() -> None:
    class BlockingProvider:
        name = "blocking-test"

        def __init__(self) -> None:
            self.started = threading.Event()

        async def generate(self, messages: Sequence[BaseMessage]) -> str:
            self.started.set()
            await asyncio.sleep(30)
            return "This response should not be reached."

    provider = BlockingProvider()
    settings = Settings(database_url="sqlite:///:memory:")
    with TestClient(create_app(settings, provider)) as client:
        with ThreadPoolExecutor(max_workers=1) as pool:
            create_future = pool.submit(
                client.post,
                "/api/workflows/runs",
                json={
                    "workflow_type": "business_research",
                    "objective": "Cancel an actively running decision workflow",
                },
            )
            assert provider.started.wait(timeout=10)
            runs = client.get("/api/workflows/runs")
            assert runs.status_code == 200
            running = next(run for run in runs.json() if run["status"] == "running")

            cancelled = client.post(
                f"/api/workflows/runs/{running['id']}/cancel"
            )
            response = create_future.result(timeout=10)

    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert any(step["status"] == "cancelled" for step in cancelled.json()["steps"])
    assert response.status_code == 201
    assert response.json()["status"] == "cancelled"
