from typing import Any

from app.schemas.coordination import AgentResult


class AnalysisAgent:
    id = "analysis"
    name = "Analysis Agent"

    def run(self, objective: str, research: dict[str, Any]) -> AgentResult:
        findings = research.get("output", {}).get("findings", [])
        risks: list[str] = []
        opportunities: list[str] = []
        insights: list[str] = []
        for finding in findings:
            if not isinstance(finding, dict):
                continue
            source = finding.get("source", "research")
            status = finding.get("status")
            output = finding.get("output")
            if status in {"unavailable", "failed", "pending_approval"}:
                risks.append(f"{source} evidence is {status}; verify it before relying on it.")
                continue
            if source == "calculator" and isinstance(output, dict):
                insights.append(
                    f"The validated calculation result is {output.get('formatted_result', output.get('result'))}."
                )
                opportunities.append("Use the computed result as a verified input to the next step.")
            elif source == "database_query" and isinstance(output, dict):
                insights.append(f"The task query returned {output.get('count', 0)} record(s).")
            elif source == "web_research":
                insights.append("External research was retrieved and should be checked against its cited sources.")
            elif source == "weather":
                insights.append("Current weather information was retrieved for the requested location.")
            elif source == "enterprise_task":
                insights.append("The business task operation returned a structured task record.")
            elif source == "long_term_memory":
                insights.append("Relevant previously stored knowledge is available for this request.")

        if not findings:
            insights.append("No external evidence was available; recommendations should remain provisional.")
            risks.append("The request may need additional context or a specific research source.")
        if not opportunities:
            opportunities.append("Clarify constraints and gather the most decision-relevant evidence.")

        return AgentResult(
            agent_id=self.id,
            agent_name=self.name,
            status="completed",
            summary=f"Analyzed {len(findings)} research finding(s) for the objective.",
            output={
                "objective": objective,
                "insights": insights,
                "risks": risks,
                "opportunities": opportunities,
                "evidence_count": len(findings),
            },
            handoff_to=["decision"],
        )
