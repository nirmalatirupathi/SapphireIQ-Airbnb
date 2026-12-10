import logging
import operator
import inspect
from typing import Annotated, Any, TypedDict
from uuid import uuid4
from datetime import datetime, timezone

from langgraph.graph import END, START, StateGraph

from app.agents.analysis import AnalysisAgent
from app.agents.decision import DecisionAgent
from app.agents.planning import PlanningAgent
from app.agents.research import ResearchAgent
from app.memory.store import MemoryStore
from app.schemas.coordination import AgentResult
from app.services.llm import LLMProvider, ProviderError
from app.tools.registry import ToolRegistry

logger = logging.getLogger(__name__)


def _merge_dicts(
    current: dict[str, Any], update: dict[str, Any]
) -> dict[str, Any]:
    return {**current, **update}


class WorkflowState(TypedDict, total=False):
    execution_id: str
    conversation_id: str
    objective: str
    history: list[dict[str, str]]
    shared_context: Annotated[dict[str, Any], _merge_dicts]
    activity_events: Annotated[list[dict[str, Any]], operator.add]


class AgentCoordinator:
    def __init__(
        self,
        provider: LLMProvider,
        registry: ToolRegistry,
        memory_store: MemoryStore,
    ) -> None:
        self._provider = provider
        self._registry = registry
        self._memory = memory_store
        self._planning = PlanningAgent()
        self._research = ResearchAgent()
        self._analysis = AnalysisAgent()
        self._decision = DecisionAgent(provider)
        builder = StateGraph(WorkflowState)
        builder.add_node("planning", self._planning_node)
        builder.add_node("research", self._research_node)
        builder.add_node("analysis", self._analysis_node)
        builder.add_node("decision", self._decision_node)
        builder.add_edge(START, "planning")
        builder.add_edge("planning", "research")
        builder.add_edge("research", "analysis")
        builder.add_edge("analysis", "decision")
        builder.add_edge("decision", END)
        self._graph = builder.compile()

    async def run(
        self,
        objective: str,
        conversation_id: str,
        history: list[dict[str, str]],
    ) -> dict[str, Any]:
        execution_id = str(uuid4())
        self._memory.create_workflow(conversation_id, objective, execution_id)
        try:
            result = await self._graph.ainvoke(
                {
                    "execution_id": execution_id,
                    "conversation_id": conversation_id,
                    "objective": objective,
                    "history": history,
                    "shared_context": {
                        "objective": objective,
                        "conversation_history": history,
                    },
                    "activity_events": [],
                }
            )
            context = result["shared_context"]
            decision = context.get("decision", {})
            if decision.get("status") != "completed":
                raise ProviderError(
                    "The Decision Agent could not complete this workflow."
                )
            activities = result.get("activity_events", [])
            status = (
                "completed_with_warnings"
                if any(item["status"] == "failed" for item in activities)
                else "completed"
            )
            response = {
                "id": execution_id,
                "conversation_id": conversation_id,
                "status": status,
                "agent_results": [
                    context[agent_id]
                    for agent_id in ("planning", "research", "analysis", "decision")
                ],
                "activities": activities,
            }
            self._memory.finish_workflow(execution_id, status, response)
            final_response = decision["output"]["final_response"]
            self._memory.save_memory(
                content=(
                    f"Objective: {objective}\n"
                    f"Decision: {decision['output']['recommendation']}\n"
                    f"Reasoning: {' '.join(decision['output']['rationale'])}"
                ),
                category="execution",
                source="agent_workflow",
                conversation_id=conversation_id,
                metadata={"execution_id": execution_id, "status": status},
            )
            if objective.casefold().startswith(("remember ", "remember that ")):
                knowledge = objective.split(" ", 1)[1].strip()
                if knowledge.casefold().startswith("that "):
                    knowledge = knowledge[5:]
                if knowledge:
                    self._memory.save_memory(
                        content=knowledge,
                        category="knowledge",
                        source="user",
                        conversation_id=conversation_id,
                        metadata={"execution_id": execution_id},
                    )
            tool_executions = context.get("research", {}).get("output", {}).get(
                "tool_executions", []
            )
            return {
                **response,
                "reply": final_response,
                "agent_name": self._decision.name,
                "provider": self._provider.name,
                "tool_executions": tool_executions,
            }
        except Exception as exc:
            self._memory.finish_workflow(
                execution_id,
                "failed",
                error="Workflow execution failed; inspect agent activity for details.",
            )
            if isinstance(exc, ProviderError):
                raise
            logger.exception("Agent workflow %s failed", execution_id)
            raise ProviderError(
                "The agent workflow could not complete this request."
            ) from exc

    async def _planning_node(self, state: WorkflowState) -> dict[str, Any]:
        memory = self._memory.search_memories(state["objective"], limit=5)

        def execute() -> AgentResult:
            return self._planning.run(state["objective"], memory)

        return await self._record_agent(
            state,
            self._planning.id,
            {"objective": state["objective"], "memory_count": len(memory)},
            execute,
        )

    async def _research_node(self, state: WorkflowState) -> dict[str, Any]:
        async def execute() -> AgentResult:
            return await self._research.run(
                state["objective"], self._registry, self._memory
            )

        return await self._record_agent(
            state,
            self._research.id,
            {
                "objective": state["objective"],
                "planning_handoff": state["shared_context"].get("planning", {}),
            },
            execute,
        )

    async def _analysis_node(self, state: WorkflowState) -> dict[str, Any]:
        async def execute() -> AgentResult:
            return self._analysis.run(
                state["objective"], state["shared_context"].get("research", {})
            )

        return await self._record_agent(
            state,
            self._analysis.id,
            {"shared_research": state["shared_context"].get("research", {})},
            execute,
        )

    async def _decision_node(self, state: WorkflowState) -> dict[str, Any]:
        async def execute() -> AgentResult:
            return await self._decision.run(
                state["objective"],
                state["shared_context"].get("planning", {}),
                state["shared_context"].get("research", {}),
                state["shared_context"].get("analysis", {}),
                state.get("history", []),
            )

        return await self._record_agent(
            state,
            self._decision.id,
            {
                "planning": state["shared_context"].get("planning", {}),
                "research": state["shared_context"].get("research", {}),
                "analysis": state["shared_context"].get("analysis", {}),
            },
            execute,
        )

    async def _record_agent(
        self,
        state: WorkflowState,
        agent_id: str,
        input_data: dict[str, Any],
        execute,
    ) -> dict[str, Any]:
        activity_id = self._memory.start_agent_activity(
            state["execution_id"], agent_id, input_data
        )
        started_at = datetime.now(timezone.utc)
        try:
            execution = execute()
            agent_result = await execution if inspect.isawaitable(execution) else execution
            status = agent_result.status
            error = None
        except ProviderError as exc:
            agent_result = AgentResult(
                agent_id=agent_id,
                agent_name=self._agent_name(agent_id),
                status="failed",
                summary="The configured provider could not complete this agent step.",
                output={},
                handoff_to=[],
            )
            self._memory.finish_agent_activity(
                activity_id,
                "failed",
                output_data=agent_result.model_dump(mode="json"),
                error=str(exc),
            )
            raise
        except Exception:
            logger.exception(
                "Agent %s failed during workflow %s",
                agent_id,
                state["execution_id"],
            )
            status = "failed"
            error = "Agent step failed; inspect server logs for details."
            agent_result = AgentResult(
                agent_id=agent_id,
                agent_name=self._agent_name(agent_id),
                status="failed",
                summary=error,
                output={},
                handoff_to=[],
            )
        agent_data = agent_result.model_dump(mode="json")
        self._memory.finish_agent_activity(
            activity_id, status, output_data=agent_data, error=error
        )
        completed_at = datetime.now(timezone.utc)
        return {
            "shared_context": {agent_id: agent_data},
            "activity_events": [
                {
                    "id": activity_id,
                    "agent_id": agent_id,
                    "status": status,
                    "input": input_data,
                    "output": agent_data,
                    "error": error,
                    "started_at": started_at.isoformat(),
                    "completed_at": completed_at.isoformat(),
                }
            ],
        }

    def _agent_name(self, agent_id: str) -> str:
        return next(
            agent.name
            for agent in (
                self._planning,
                self._research,
                self._analysis,
                self._decision,
            )
            if agent.id == agent_id
        )
