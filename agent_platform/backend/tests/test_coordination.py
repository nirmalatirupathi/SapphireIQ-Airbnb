import asyncio
from collections.abc import Sequence

from fastapi.testclient import TestClient
from langchain_core.messages import BaseMessage, HumanMessage

from app.agents.analysis import AnalysisAgent
from app.agents.decision import DecisionAgent
from app.agents.planning import PlanningAgent
from app.agents.research import ResearchAgent
from app.core.config import Settings
from app.main import create_app
from app.memory.store import MemoryStore
from app.services.llm import MockLLMProvider, ProviderError


class HistoryRecordingProvider:
    name = "mock"

    def __init__(self) -> None:
        self.calls: list[Sequence[BaseMessage]] = []

    async def generate(self, messages: Sequence[BaseMessage]) -> str:
        self.calls.append(messages)
        current = next(
            item.content for item in reversed(messages) if isinstance(item, HumanMessage)
        )
        return f"Decision for: {current}"


class FailingDecisionProvider:
    name = "mock"

    async def generate(self, messages: Sequence[BaseMessage]) -> str:
        raise ProviderError("The decision provider is unavailable.")


def test_planning_analysis_and_decision_agents_run_independently() -> None:
    plan = PlanningAgent().run("Launch a product", [])
    assert plan.status == "completed"
    assert plan.output["required_agents"] == ["research", "analysis", "decision"]
    assert plan.handoff_to == ["research"]

    analysis = AnalysisAgent().run(
        "Launch a product",
        {
            "output": {
                "findings": [
                    {"source": "web_research", "status": "success", "output": {}},
                    {
                        "source": "weather",
                        "status": "unavailable",
                        "output": None,
                    },
                ]
            }
        },
    )
    assert analysis.status == "completed"
    assert analysis.output["risks"]
    assert analysis.output["opportunities"]
    assert analysis.handoff_to == ["decision"]

    decision = asyncio.run(
        DecisionAgent(MockLLMProvider()).run(
            "Launch a product",
            plan.model_dump(mode="json"),
            {"status": "completed", "output": {"findings": []}},
            analysis.model_dump(mode="json"),
            [],
        )
    )
    assert decision.status == "completed"
    assert "Recommendation:" in decision.output["final_response"]
    assert decision.handoff_to == []


def test_research_agent_uses_registered_tools_and_retrieves_memory() -> None:
    with TestClient(create_app(Settings(database_url="sqlite:///:memory:"))) as client:
        memory: MemoryStore = client.app.state.memory_store
        memory.save_memory(
            "Calculate 12 * 8 was a previous tool operation with a result of 96.",
            category="knowledge",
            source="user",
        )
        assert memory.search_memories("Weather report for Tokyo", limit=5) == []
        research = asyncio.run(
            ResearchAgent().run(
                "Calculate 12 * 8",
                client.app.state.tool_registry,
                memory,
            )
        )

    assert research.status == "completed"
    assert research.output["tool_executions"][0]["output"]["result"] == 96
    assert research.output["memory_retrieval_count"] == 1
    assert any("previous tool operation" in item["output"].get("content", "") for item in research.output["findings"])
    assert research.handoff_to == ["analysis"]


def test_langgraph_handoffs_and_shared_outputs_are_persisted() -> None:
    with TestClient(create_app(Settings(database_url="sqlite:///:memory:"))) as client:
        response = client.post("/api/chat", json={"message": "Calculate 12 * 8"})
        activities = client.get("/api/agents/activity")
        executions = client.get("/api/agents/executions")

    assert response.status_code == 200
    body = response.json()
    assert [item["agent_id"] for item in body["agent_results"]] == [
        "planning",
        "research",
        "analysis",
        "decision",
    ]
    assert body["agent_results"][0]["handoff_to"] == ["research"]
    assert body["agent_results"][1]["output"]["tool_executions"][0]["output"]["result"] == 96
    assert "Calculator result: 96" in body["reply"]
    assert len(activities.json()) == 4
    assert [item["agent_id"] for item in executions.json()[0]["activities"]] == [
        "planning",
        "research",
        "analysis",
        "decision",
    ]
    assert executions.json()[0]["status"] == "completed"


def test_short_term_conversation_history_is_persistent_between_chat_turns() -> None:
    provider = HistoryRecordingProvider()
    settings = Settings(database_url="sqlite:///:memory:")
    with TestClient(create_app(settings, provider)) as client:
        first = client.post("/api/chat", json={"message": "We are planning a product launch."})
        conversation_id = first.json()["conversation_id"]
        second = client.post(
            "/api/chat",
            json={"message": "What objective did I mention?", "conversation_id": conversation_id},
        )
        stored = client.get(f"/api/memory/conversations/{conversation_id}")

    assert second.status_code == 200
    assert any(
        isinstance(item, HumanMessage) and item.content == "We are planning a product launch."
        for item in provider.calls[1]
    )
    assert [item["role"] for item in stored.json()["messages"]] == [
        "user",
        "assistant",
        "user",
        "assistant",
    ]
    assert stored.json()["turn_count"] == 4


def test_long_term_vector_memory_persists_across_app_instances_and_is_retrievable(tmp_path) -> None:
    database_path = (tmp_path / "persistent-memory.db").as_posix()
    settings = Settings(database_url=f"sqlite:///{database_path}")
    with TestClient(create_app(settings)) as client:
        created = client.post(
            "/api/memory/knowledge",
            json={"content": "Project launch target is September 20."},
        )
        memory_id = created.json()["id"]

    with TestClient(create_app(settings)) as client:
        search = client.get("/api/memory/knowledge", params={"q": "launch target date"})

    assert created.status_code == 201
    assert search.status_code == 200
    matches = search.json()["memories"]
    assert matches[0]["id"] == memory_id
    assert matches[0]["relevance"] > 0.5


def test_agent_registry_and_safe_memory_deletion() -> None:
    with TestClient(create_app(Settings(database_url="sqlite:///:memory:"))) as client:
        agents = client.get("/api/agents")
        conversation = client.post("/api/chat", json={"message": "Remember that launches need QA."})
        conversation_id = conversation.json()["conversation_id"]
        memories = client.get("/api/memory/knowledge")
        knowledge = next(item for item in memories.json()["memories"] if item["category"] == "knowledge")
        removed_knowledge = client.delete(f"/api/memory/knowledge/{knowledge['id']}")
        removed_conversation = client.delete(f"/api/memory/conversations/{conversation_id}")
        missing_conversation = client.get(f"/api/memory/conversations/{conversation_id}")

    assert [item["id"] for item in agents.json()] == [
        "planning",
        "research",
        "analysis",
        "decision",
    ]
    assert all(item["status"] == "active" for item in agents.json())
    assert removed_knowledge.json() == {"deleted": True}
    assert removed_conversation.json() == {"deleted": True}
    assert missing_conversation.status_code == 404


def test_decision_provider_failure_is_reported_and_tracked() -> None:
    settings = Settings(database_url="sqlite:///:memory:")
    with TestClient(create_app(settings, FailingDecisionProvider())) as client:
        response = client.post("/api/chat", json={"message": "Assess my project"})
        executions = client.get("/api/agents/executions")
        activity = client.get("/api/agents/activity")

    assert response.status_code == 502
    assert response.json()["detail"] == "The decision provider is unavailable."
    assert executions.json()[0]["status"] == "failed"
    assert executions.json()[0]["activities"][-1]["agent_id"] == "decision"
    assert executions.json()[0]["activities"][-1]["status"] == "failed"
    assert len(activity.json()) == 4
