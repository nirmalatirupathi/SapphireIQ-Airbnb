from typing import Any

from app.agents.tool_selection import ToolSelection, select_tool
from app.memory.store import MemoryStore
from app.schemas.coordination import AgentResult
from app.tools.registry import ToolRegistry


class ResearchAgent:
    id = "research"
    name = "Research Agent"

    async def run(
        self,
        objective: str,
        registry: ToolRegistry,
        memory_store: MemoryStore,
        tool_selection: ToolSelection | None = None,
        select_from_objective: bool = True,
    ) -> AgentResult:
        selection = tool_selection
        if selection is None and select_from_objective:
            selection = select_tool(objective)
        executions: list[dict[str, Any]] = []
        if selection:
            execution = await registry.execute(selection.tool_name, selection.inputs)
            executions.append(execution.model_dump(mode="json"))

        memories = memory_store.search_memories(objective, limit=5)
        memories = [
            item for item in memories
            if item.get("relevance") is None or item["relevance"] >= 0.15
        ]
        evidence = [
            {
                "source": item["tool_name"],
                "status": item["status"],
                "output": item["output"],
                "error": item["error"],
            }
            for item in executions
        ]
        evidence.extend(
            {
                "source": "long_term_memory",
                "status": "retrieved",
                "output": {
                    "memory_id": item["id"],
                    "category": item["category"],
                    "content": item["content"][:1200],
                    "relevance": item["relevance"],
                },
                "error": None,
            }
            for item in memories
        )
        if evidence:
            summary = f"Collected {len(evidence)} evidence item(s)."
        elif selection:
            summary = f"The {selection.tool_name} tool did not return usable evidence."
        else:
            summary = "No matching tool was required; no relevant saved knowledge was found."

        return AgentResult(
            agent_id=self.id,
            agent_name=self.name,
            status="completed",
            summary=summary,
            output={
                "findings": evidence,
                "tool_executions": executions,
                "memory_retrieval_count": len(memories),
            },
            handoff_to=["analysis"],
        )
