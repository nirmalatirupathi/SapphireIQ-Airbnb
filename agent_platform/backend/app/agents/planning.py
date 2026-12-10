from app.schemas.coordination import AgentResult


class PlanningAgent:
    id = "planning"
    name = "Planning Agent"

    def run(self, objective: str, memory_context: list[dict[str, object]]) -> AgentResult:
        steps = [
            f"Define success criteria and constraints for: {objective}",
            f"Collect decision-relevant evidence for: {objective}",
            "Analyze evidence, assumptions, risks, and opportunities.",
            "Choose a recommendation and explain the next steps.",
        ]
        return AgentResult(
            agent_id=self.id,
            agent_name=self.name,
            status="completed",
            summary=f"Prepared a four-step plan for: {objective}",
            output={
                "objective": objective,
                "steps": steps,
                "required_agents": ["research", "analysis", "decision"],
                "relevant_memory_count": len(memory_context),
            },
            handoff_to=["research"],
        )
