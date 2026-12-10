import asyncio
import hashlib
import json
import logging
import time
from datetime import datetime, timezone
from typing import Annotated, Any, TypedDict
from uuid import uuid4

from langgraph.graph import END, START, StateGraph
from sqlalchemy import desc, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.agents.analysis import AnalysisAgent
from app.agents.decision import DecisionAgent
from app.agents.planning import PlanningAgent
from app.agents.research import ResearchAgent
from app.agents.tool_selection import ToolSelection
from app.core.config import Settings
from app.memory.store import MemoryStore
from app.schemas.coordination import AgentResult
from app.services.llm import LLMProvider, ProviderError
from app.tools.registry import ToolRegistry
from app.workflows.models import (
    AutomationRunRecord,
    DecisionRecord,
    WorkflowApprovalRecord,
    WorkflowStepRecord,
)
from app.workflows.schemas import WorkflowRunRequest

logger = logging.getLogger(__name__)

WORKFLOW_TEMPLATES: tuple[dict[str, Any], ...] = (
    {
        "id": "business_research",
        "name": "Business Research & Recommendation",
        "description": "Research the objective, assess cited evidence and produce a recommendation.",
        "steps": ["planning", "research", "analysis", "decision"],
        "mutation": False,
    },
    {
        "id": "task_planning_execution",
        "name": "Business Task Planning & Execution",
        "description": "Plan a task, assess context, recommend an action, then wait for human approval before creating it.",
        "steps": ["planning", "research", "analysis", "decision", "approval", "task_execution"],
        "mutation": True,
    },
    {
        "id": "data_analysis",
        "name": "Data Analysis & Decision Support",
        "description": "Read permitted task data, analyze the results and recommend next steps.",
        "steps": ["planning", "research", "analysis", "decision"],
        "mutation": False,
    },
)
_TEMPLATES_BY_ID = {item["id"]: item for item in WORKFLOW_TEMPLATES}


def _merge_context(
    current: dict[str, Any], update: dict[str, Any]
) -> dict[str, Any]:
    return {**current, **update}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AutomationState(TypedDict, total=False):
    run_id: str
    workflow_type: str
    objective: str
    task_title: str | None
    task_description: str
    shared_context: Annotated[dict[str, Any], _merge_context]
    status: str


class WorkflowService:
    def __init__(
        self,
        session_factory: sessionmaker[Session],
        provider: LLMProvider,
        registry: ToolRegistry,
        memory_store: MemoryStore,
        settings: Settings,
    ) -> None:
        self._session_factory = session_factory
        self._provider = provider
        self._registry = registry
        self._memory = memory_store
        self._workflow_timeout_seconds = settings.workflow_timeout_seconds
        self._execution_semaphore = asyncio.Semaphore(
            settings.workflow_max_concurrency
        )
        self._active_tasks: dict[str, asyncio.Task[None]] = {}
        self._planning = PlanningAgent()
        self._research = ResearchAgent()
        self._analysis = AnalysisAgent()
        self._decision = DecisionAgent(provider)
        builder = StateGraph(AutomationState)
        builder.add_node("planning", self._planning_step)
        builder.add_node("research", self._research_step)
        builder.add_node("analysis", self._analysis_step)
        builder.add_node("decision", self._decision_step)
        builder.add_node("awaiting_approval", self._await_approval)
        builder.add_node("complete", self._complete)
        builder.add_edge(START, "planning")
        builder.add_edge("planning", "research")
        builder.add_edge("research", "analysis")
        builder.add_edge("analysis", "decision")
        builder.add_conditional_edges(
            "decision",
            self._decision_route,
            {"awaiting_approval": "awaiting_approval", "complete": "complete"},
        )
        builder.add_edge("awaiting_approval", END)
        builder.add_edge("complete", END)
        self._graph = builder.compile()

    @staticmethod
    def templates() -> list[dict[str, Any]]:
        return [dict(item) for item in WORKFLOW_TEMPLATES]

    async def create_run(
        self, payload: WorkflowRunRequest, created_by: str
    ) -> dict[str, Any]:
        template = _TEMPLATES_BY_ID[payload.workflow_type]
        request_data = payload.model_dump(exclude={"idempotency_key"})
        request_hash = hashlib.sha256(
            json.dumps(request_data, sort_keys=True).encode("utf-8")
        ).hexdigest()
        with self._session_factory() as session:
            if payload.idempotency_key:
                existing = session.scalar(
                    select(AutomationRunRecord).where(
                        AutomationRunRecord.idempotency_key == payload.idempotency_key
                    )
                )
                if existing:
                    if existing.request_hash != request_hash:
                        raise ValueError(
                            "This idempotency key was already used for a different request."
                        )
                    run_id = existing.id
                    should_execute = existing.status in {"queued", "interrupted"}
                    session_idempotency_reuse = True
                else:
                    should_execute = True
                    session_idempotency_reuse = False
                    run_id = str(uuid4())
            else:
                should_execute = True
                session_idempotency_reuse = False
                run_id = str(uuid4())
            if not session_idempotency_reuse:
                record = AutomationRunRecord(
                    id=run_id,
                    workflow_type=payload.workflow_type,
                    definition_version=1,
                    definition_snapshot=template,
                    objective=payload.objective.strip(),
                    task_title=payload.task_title.strip() if payload.task_title else None,
                    task_description=payload.task_description.strip(),
                    status="queued",
                    idempotency_key=payload.idempotency_key,
                    request_hash=request_hash,
                    state_data={},
                    created_by=created_by,
                )
                session.add(record)
                try:
                    session.commit()
                except IntegrityError:
                    session.rollback()
                    existing = session.scalar(
                        select(AutomationRunRecord).where(
                            AutomationRunRecord.idempotency_key
                            == payload.idempotency_key
                        )
                    )
                    if existing is None or existing.request_hash != request_hash:
                        raise ValueError(
                            "This idempotency key was already used for a different request."
                        )
                    run_id = existing.id
                    should_execute = existing.status in {"queued", "interrupted"}
            if should_execute:
                await self._execute_run(run_id)
        return self.get_run(run_id)

    async def retry_run(self, run_id: str) -> dict[str, Any]:
        with self._session_factory() as session:
            record = session.get(AutomationRunRecord, run_id)
            if record is None:
                raise LookupError("Workflow run was not found.")
            if record.status not in {"failed", "interrupted"}:
                raise ValueError("Only failed or interrupted runs can be retried.")
            if record.approved_by and record.workflow_type == "task_planning_execution":
                raise ValueError(
                    "Approved task mutations must be resumed through the approval endpoint."
                )
            record.status = "queued"
            record.error = None
            record.completed_at = None
            session.commit()
        await self._execute_run(run_id)
        return self.get_run(run_id)

    async def _execute_run(self, run_id: str) -> None:
        async with self._execution_semaphore:
            task = asyncio.create_task(self._execute_run_with_limit(run_id))
            self._active_tasks[run_id] = task
            try:
                await task
            except asyncio.CancelledError:
                if not task.cancelled():
                    raise
            finally:
                self._active_tasks.pop(run_id, None)

    async def _execute_run_with_limit(self, run_id: str) -> None:
        with self._session_factory() as session:
            record = session.get(AutomationRunRecord, run_id)
            if record is None or record.status not in {"queued", "interrupted"}:
                return
            record.status = "running"
            record.started_at = _utcnow()
            record.error = None
            session.commit()
            state: AutomationState = {
                "run_id": record.id,
                "workflow_type": record.workflow_type,
                "objective": record.objective,
                "task_title": record.task_title,
                "task_description": record.task_description or "",
                "shared_context": {
                    "objective": record.objective,
                    "workflow_type": record.workflow_type,
                },
                "status": "running",
            }
        try:
            async with asyncio.timeout(self._workflow_timeout_seconds):
                result = await self._graph.ainvoke(state)
            with self._session_factory() as session:
                record = session.get(AutomationRunRecord, run_id)
                if record is None or record.status == "cancelled":
                    return
                final_context = result.get("shared_context", {})
                decision = final_context.get("decision", {}).get("output", {})
                recommendation = self._decision_record_data(
                    record.workflow_type, decision, final_context
                )
                record.state_data = final_context
                record.result_data = {
                    "agent_results": [
                        final_context[key]
                        for key in ("planning", "research", "analysis", "decision")
                        if key in final_context
                    ],
                    "recommendation": recommendation,
                }
                record.status = result.get("status", "completed")
                record.completed_at = (
                    _utcnow() if record.status == "completed" else None
                )
                record.error = None
                decision_record = session.scalar(
                    select(DecisionRecord).where(
                        DecisionRecord.workflow_run_id == record.id
                    )
                )
                if decision_record is None:
                    session.add(
                        DecisionRecord(
                            workflow_run_id=record.id,
                            recommendation=recommendation,
                            status=(
                                "awaiting_approval"
                                if record.status == "awaiting_approval"
                                else "proposed"
                            ),
                        )
                    )
                else:
                    decision_record.recommendation = recommendation
                    decision_record.status = (
                        "awaiting_approval"
                        if record.status == "awaiting_approval"
                        else "proposed"
                    )
                session.commit()
        except Exception as exc:
            logger.exception("Workflow run %s failed", run_id)
            with self._session_factory() as session:
                record = session.get(AutomationRunRecord, run_id)
                if record is not None and record.status != "cancelled":
                    record.status = "failed"
                    record.error = "Workflow execution failed; inspect step logs for details."
                    record.completed_at = _utcnow()
                    session.commit()
            if isinstance(exc, ProviderError):
                return

    async def _planning_step(self, state: AutomationState) -> dict[str, Any]:
        objective = state["objective"]
        memory = self._memory.search_memories(objective, limit=5)
        return await self._run_agent_step(
            state,
            "planning",
            {"objective": objective, "memory_count": len(memory)},
            lambda: self._planning.run(objective, memory),
        )

    async def _research_step(self, state: AutomationState) -> dict[str, Any]:
        workflow_type = state["workflow_type"]
        objective = state["objective"]
        selection: ToolSelection | None = None
        select_from_objective = False
        if workflow_type == "business_research":
            selection = ToolSelection("web_research", {"query": objective, "max_results": 5})
        elif workflow_type == "data_analysis":
            selection = ToolSelection(
                "database_query", {"resource": "tasks", "action": "list", "limit": 100}
            )
        async def execute() -> AgentResult:
            return await self._research.run(
                objective,
                self._registry,
                self._memory,
                tool_selection=selection,
                select_from_objective=select_from_objective,
            )
        return await self._run_agent_step(
            state,
            "research",
            {"objective": objective, "tool": selection.tool_name if selection else None},
            execute,
        )

    async def _analysis_step(self, state: AutomationState) -> dict[str, Any]:
        context = state["shared_context"]
        return await self._run_agent_step(
            state,
            "analysis",
            {"research": context.get("research", {})},
            lambda: self._analysis.run(state["objective"], context.get("research", {})),
        )

    async def _decision_step(self, state: AutomationState) -> dict[str, Any]:
        context = state["shared_context"]
        async def execute() -> AgentResult:
            return await self._decision.run(
                state["objective"],
                context.get("planning", {}),
                context.get("research", {}),
                context.get("analysis", {}),
                [],
            )
        return await self._run_agent_step(
            state,
            "decision",
            {"planning": context.get("planning", {}), "analysis": context.get("analysis", {})},
            execute,
        )

    async def _run_agent_step(
        self,
        state: AutomationState,
        step_key: str,
        input_data: dict[str, Any],
        execute,
    ) -> dict[str, Any]:
        with self._session_factory() as session:
            run = session.get(AutomationRunRecord, state["run_id"])
            if run is None or run.status == "cancelled":
                raise InterruptedError("Workflow was cancelled.")
            step = session.scalar(
                select(WorkflowStepRecord).where(
                    WorkflowStepRecord.run_id == state["run_id"],
                    WorkflowStepRecord.step_key == step_key,
                )
            )
            if step is None:
                step = WorkflowStepRecord(
                    run_id=state["run_id"],
                    step_key=step_key,
                    agent_id=step_key,
                    status="running",
                    attempt=1,
                    input_data=input_data,
                    started_at=_utcnow(),
                )
                session.add(step)
            else:
                step.status = "running"
                step.attempt += 1
                step.input_data = input_data
                step.output_data = None
                step.error = None
                step.started_at = _utcnow()
                step.completed_at = None
            session.commit()
            step_id = step.id
            attempt = step.attempt
        started = time.perf_counter()
        try:
            for retry in range(2):
                try:
                    agent_result = execute()
                    if asyncio.iscoroutine(agent_result):
                        agent_result = await agent_result
                    break
                except ProviderError:
                    if retry == 1:
                        raise
                    await asyncio.sleep(0.1)
            output = agent_result.model_dump(mode="json")
            with self._session_factory() as session:
                step = session.get(WorkflowStepRecord, step_id)
                if step:
                    step.status = agent_result.status
                    step.output_data = output
                    step.completed_at = _utcnow()
                    step.duration_ms = round((time.perf_counter() - started) * 1000)
                    session.commit()
            return {"shared_context": {step_key: output}}
        except Exception as exc:
            with self._session_factory() as session:
                step = session.get(WorkflowStepRecord, step_id)
                if step:
                    step.status = "failed"
                    step.error = "Agent step failed; inspect server logs for details."
                    step.completed_at = _utcnow()
                    step.duration_ms = round((time.perf_counter() - started) * 1000)
                    session.commit()
            if not isinstance(exc, (ProviderError, InterruptedError)):
                logger.exception("Workflow step %s failed on attempt %s", step_key, attempt)
            raise

    @staticmethod
    def _decision_route(state: AutomationState) -> str:
        if state.get("workflow_type") == "task_planning_execution":
            return "awaiting_approval"
        return "complete"

    async def _await_approval(self, _state: AutomationState) -> dict[str, Any]:
        return {"status": "awaiting_approval"}

    async def _complete(self, _state: AutomationState) -> dict[str, Any]:
        return {"status": "completed"}

    def _decision_record_data(
        self,
        workflow_type: str,
        decision: dict[str, Any],
        context: dict[str, Any],
    ) -> dict[str, Any]:
        research = context.get("research", {}).get("output", {})
        findings = research.get("findings", [])
        failed_evidence = any(
            item.get("status") in {"failed", "unavailable"}
            for item in findings
            if isinstance(item, dict)
        )
        evidence_count = len(findings)
        confidence = (
            "low"
            if failed_evidence or evidence_count == 0
            else "medium"
        )
        confidence_basis = (
            "Evidence is missing or an integrated source was unavailable."
            if confidence == "low"
            else "A limited set of application/tool results is available; verify sources before acting."
        )
        if any(item.get("source") == "calculator" for item in findings if isinstance(item, dict)):
            confidence = "high"
            confidence_basis = (
                "The calculation was validated by the calculator tool; this confidence applies only "
                "to the arithmetic result, not to broader business assumptions."
            )
        recommendation = decision.get("recommendation", "No recommendation was produced.")
        evidence_summary = []
        for item in findings:
            if not isinstance(item, dict):
                continue
            output = item.get("output")
            output = output if isinstance(output, dict) else {}
            evidence_summary.append(
                {
                    "source": item.get("source"),
                    "status": item.get("status"),
                    "summary": (
                        output.get("answer")
                        or output.get("count")
                        or output.get("content")
                        or item.get("error")
                    ),
                }
            )
        alternatives = [
            {
                "option": "Follow the recommendation",
                "basis": recommendation,
                "tradeoffs": decision.get("risks", []),
            },
            {
                "option": "Defer action and gather more evidence",
                "basis": "Use this option when current sources are missing, unavailable, or insufficient.",
                "tradeoffs": decision.get("opportunities", []),
            },
        ]
        if workflow_type == "task_planning_execution":
            alternatives[0]["basis"] = (
                "Create the requested business task only after an authorized human approves it."
            )
        return {
            "objective": decision.get("objective"),
            "recommendation": recommendation,
            "final_response": decision.get("final_response"),
            "rationale": decision.get("rationale", []),
            "risks": decision.get("risks", []),
            "opportunities": decision.get("opportunities", []),
            "next_steps": decision.get("next_steps", []),
            "alternatives": alternatives,
            "confidence": confidence,
            "confidence_basis": confidence_basis,
            "evidence": evidence_summary,
        }

    def get_run(self, run_id: str) -> dict[str, Any]:
        with self._session_factory() as session:
            run = session.get(AutomationRunRecord, run_id)
            if run is None:
                raise LookupError("Workflow run was not found.")
            steps = session.scalars(
                select(WorkflowStepRecord)
                .where(WorkflowStepRecord.run_id == run.id)
                .order_by(WorkflowStepRecord.started_at, WorkflowStepRecord.id)
            ).all()
            return self._run_data(run, steps)

    def list_runs(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._session_factory() as session:
            runs = session.scalars(
                select(AutomationRunRecord)
                .order_by(desc(AutomationRunRecord.created_at))
                .limit(limit)
            ).all()
            if not runs:
                return []
            steps = session.scalars(
                select(WorkflowStepRecord)
                .where(
                    WorkflowStepRecord.run_id.in_([run.id for run in runs])
                )
                .order_by(WorkflowStepRecord.started_at, WorkflowStepRecord.id)
            ).all()
            steps_by_run: dict[str, list[WorkflowStepRecord]] = {}
            for step in steps:
                steps_by_run.setdefault(step.run_id, []).append(step)
            return [
                self._run_data(run, steps_by_run.get(run.id, []))
                for run in runs
            ]

    @staticmethod
    def _run_data(
        run: AutomationRunRecord, steps: list[WorkflowStepRecord]
    ) -> dict[str, Any]:
        return {
            "id": run.id,
            "workflow_type": run.workflow_type,
            "definition_version": run.definition_version,
            "objective": run.objective,
            "task_title": run.task_title,
            "status": run.status,
            "created_by": run.created_by,
            "approved_by": run.approved_by,
            "created_at": run.created_at,
            "started_at": run.started_at,
            "completed_at": run.completed_at,
            "error": run.error,
            "result": run.result_data,
            "steps": [
                {
                    "id": step.id,
                    "step_key": step.step_key,
                    "agent_id": step.agent_id,
                    "status": step.status,
                    "attempt": step.attempt,
                    "input": step.input_data,
                    "output": step.output_data,
                    "error": step.error,
                    "started_at": step.started_at,
                    "completed_at": step.completed_at,
                    "duration_ms": step.duration_ms,
                }
                for step in steps
            ],
        }

    async def decide(
        self, run_id: str, decision: str, actor_id: str, note: str | None
    ) -> dict[str, Any]:
        with self._session_factory() as session:
            run = session.get(AutomationRunRecord, run_id)
            if run is None:
                raise LookupError("Workflow run was not found.")
            if run.workflow_type != "task_planning_execution":
                raise ValueError("This workflow does not contain an automated mutation.")
            if run.status != "awaiting_approval":
                raise ValueError("This workflow is not waiting for approval.")
            approval = WorkflowApprovalRecord(
                run_id=run.id,
                decision=decision,
                actor_id=actor_id,
                note=note,
            )
            session.add(approval)
            decision_record = session.scalar(
                select(DecisionRecord).where(
                    DecisionRecord.workflow_run_id == run.id
                )
            )
            if decision == "reject":
                run.status = "rejected"
                run.completed_at = _utcnow()
                if decision_record:
                    decision_record.status = "rejected"
                    decision_record.reviewed_by = actor_id
                    decision_record.reviewed_at = _utcnow()
                    decision_record.outcome = note or "The requested mutation was rejected."
                session.commit()
                return self.get_run(run.id)
            run.status = "executing"
            run.approved_by = actor_id
            if decision_record:
                decision_record.status = "approved"
                decision_record.reviewed_by = actor_id
                decision_record.reviewed_at = _utcnow()
            session.commit()
            objective = run.objective
            title = run.task_title or objective[:200]
            description = run.task_description or objective
            status = run.task_status or "open"

        payload = {
            "action": "create",
            "title": title,
            "description": description,
            "idempotency_key": f"workflow:{run_id}",
        }
        started = time.perf_counter()
        try:
            execution = await self._registry.execute(
                "enterprise_task", payload, allow_mutations=True
            )
            if execution.status != "success":
                raise RuntimeError(execution.error or "Approved task execution failed.")
            task_output = execution.output
            if isinstance(task_output, dict) and isinstance(task_output.get("task"), dict):
                created_task = dict(task_output["task"])
                if status != "open":
                    update = await self._registry.execute(
                        "enterprise_task",
                        {
                            "action": "update",
                            "task_id": created_task["id"],
                            "status": status,
                        },
                        allow_mutations=True,
                    )
                    if update.status != "success":
                        raise RuntimeError(update.error or "The task status update failed.")
                    task_output = update.output
            self._save_mutation_step(run_id, execution.model_dump(mode="json"), started)
            with self._session_factory() as session:
                run = session.get(AutomationRunRecord, run_id)
                decision_record = session.scalar(
                    select(DecisionRecord).where(
                        DecisionRecord.workflow_run_id == run_id
                    )
                )
                run.status = "completed"
                run.completed_at = _utcnow()
                run.result_data = {
                    **(run.result_data or {}),
                    "task_execution": task_output,
                    "task_tool_execution": execution.model_dump(mode="json"),
                }
                if decision_record:
                    decision_record.status = "executed"
                    decision_record.outcome = "The approved task was created in the application database."
                session.commit()
        except Exception:
            logger.exception("Approved mutation for workflow %s failed", run_id)
            with self._session_factory() as session:
                run = session.get(AutomationRunRecord, run_id)
                if run:
                    run.status = "failed"
                    run.error = "The approved task mutation failed; it can be safely retried."
                    run.completed_at = _utcnow()
                    session.commit()
            raise
        return self.get_run(run_id)

    def _save_mutation_step(
        self, run_id: str, output: dict[str, Any], started: float
    ) -> None:
        with self._session_factory() as session:
            step = session.scalar(
                select(WorkflowStepRecord).where(
                    WorkflowStepRecord.run_id == run_id,
                    WorkflowStepRecord.step_key == "task_execution",
                )
            )
            if step is None:
                step = WorkflowStepRecord(
                    run_id=run_id,
                    step_key="task_execution",
                    agent_id=None,
                    status="completed",
                    attempt=1,
                    input_data={"approval_required": True},
                    output_data=output,
                    started_at=_utcnow(),
                    completed_at=_utcnow(),
                    duration_ms=round((time.perf_counter() - started) * 1000),
                )
                session.add(step)
            else:
                step.status = "completed"
                step.output_data = output
                step.error = None
                step.attempt += 1
                step.completed_at = _utcnow()
            session.commit()

    async def cancel(self, run_id: str, actor_id: str) -> dict[str, Any]:
        with self._session_factory() as session:
            run = session.get(AutomationRunRecord, run_id)
            if run is None:
                raise LookupError("Workflow run was not found.")
            if run.status not in {"queued", "running", "awaiting_approval"}:
                raise ValueError("Only queued, running, or approval-pending runs can be cancelled.")
            if run.approved_by:
                raise ValueError("An approved mutation cannot be cancelled after approval.")
            run.status = "cancelled"
            run.completed_at = _utcnow()
            run.state_data = {**(run.state_data or {}), "cancelled_by": actor_id}
            for step in session.scalars(
                select(WorkflowStepRecord).where(
                    WorkflowStepRecord.run_id == run_id,
                    WorkflowStepRecord.status == "running",
                )
            ):
                step.status = "cancelled"
                step.error = "Workflow was cancelled by the user."
                step.completed_at = _utcnow()
            session.commit()
        active_task = self._active_tasks.get(run_id)
        if active_task is not None:
            active_task.cancel()
        return self.get_run(run_id)

    def list_decisions(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._session_factory() as session:
            rows = session.scalars(
                select(DecisionRecord)
                .order_by(desc(DecisionRecord.created_at))
                .limit(limit)
            ).all()
            return [
                {
                    "id": row.id,
                    "workflow_run_id": row.workflow_run_id,
                    "recommendation": row.recommendation,
                    "status": row.status,
                    "outcome": row.outcome,
                    "reviewed_by": row.reviewed_by,
                    "reviewed_at": row.reviewed_at,
                    "created_at": row.created_at,
                }
                for row in rows
            ]

    def analytics(self) -> dict[str, Any]:
        with self._session_factory() as session:
            counts = dict(
                session.execute(
                    select(AutomationRunRecord.status, func.count())
                    .group_by(AutomationRunRecord.status)
                ).all()
            )
            recent = session.scalars(
                select(AutomationRunRecord)
                .order_by(desc(AutomationRunRecord.created_at))
                .limit(10)
            ).all()
            durations = [
                step.duration_ms
                for step in session.scalars(select(WorkflowStepRecord)).all()
                if step.duration_ms is not None
            ]
            return {
                "workflow_runs": sum(counts.values()),
                "workflow_status_counts": counts,
                "successful_workflows": counts.get("completed", 0),
                "failed_workflows": counts.get("failed", 0),
                "active_workflows": counts.get("running", 0) + counts.get("executing", 0),
                "average_step_duration_ms": (
                    round(sum(durations) / len(durations), 2) if durations else None
                ),
                "recent_runs": [self._run_data(run, []) for run in recent],
            }

    def recover_interrupted_runs(self) -> int:
        with self._session_factory() as session:
            records = session.scalars(
                select(AutomationRunRecord).where(
                    AutomationRunRecord.status.in_(["running", "executing"])
                )
            ).all()
            for record in records:
                record.status = (
                    "awaiting_approval"
                    if record.workflow_type == "task_planning_execution"
                    and not record.approved_by
                    and session.scalar(
                        select(DecisionRecord.id).where(
                            DecisionRecord.workflow_run_id == record.id
                        )
                    )
                    else "interrupted"
                )
                record.error = "The service restarted during execution; review the saved steps before retrying."
            session.commit()
            return len(records)
