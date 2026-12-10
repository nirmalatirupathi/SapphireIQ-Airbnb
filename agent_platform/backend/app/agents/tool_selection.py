import re
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class ToolSelection:
    tool_name: str
    inputs: dict[str, Any]


_TASK_ID = r"([a-f0-9-]{8,36})"


def select_tool(message: str) -> ToolSelection | None:
    text = message.strip()

    match = re.search(r"\b(?:weather|forecast)\b.*?\b(?:in|for|at)\s+([A-Za-z][A-Za-z .'-]{1,100})", text, re.I)
    if match:
        location = re.split(r"\b(?:today|tomorrow|right now|currently)\b", match.group(1), flags=re.I)[0]
        return ToolSelection("weather", {"location": location.strip(" .,?!")})

    match = re.search(r"\b(?:create|add|make)\s+(?:a\s+)?task(?:\s+(?:called|titled|named))?\s*[:\-]?\s*(.+)", text, re.I)
    if match:
        title = match.group(1).strip(" .?!")
        if title:
            return ToolSelection(
                "enterprise_task",
                {"action": "create", "title": title[:200]},
            )

    match = re.search(
        rf"\b(?:update|complete|cancel)\s+(?:the\s+)?task(?:\s+id)?\s+{_TASK_ID}"
        r"(?:\s+(?:to\s+)?(?:status\s+)?(open|in_progress|completed|cancelled))?",
        text,
        re.I,
    )
    if match:
        action_word = re.search(r"\b(complete|cancel)\b", text, re.I)
        status = (match.group(2) or "").lower()
        if action_word and not status:
            status = "completed" if action_word.group(1).lower() == "complete" else "cancelled"
        inputs: dict[str, Any] = {"action": "update", "task_id": match.group(1)}
        if status:
            inputs["status"] = status
        return ToolSelection("enterprise_task", inputs)

    match = re.search(rf"\b(?:get|retrieve|show)\s+(?:the\s+)?task(?:\s+id)?\s+{_TASK_ID}\b", text, re.I)
    if match:
        return ToolSelection(
            "enterprise_task",
            {"action": "get", "task_id": match.group(1)},
        )

    if re.search(
        r"\b(?:list|show|find|query)\b.*\b(?:business\s+)?tasks?\b",
        text,
        re.I,
    ):
        status_match = re.search(r"\b(open|in_progress|completed|cancelled)\b", text, re.I)
        inputs: dict[str, Any] = {"action": "list"}
        if status_match:
            inputs["status"] = status_match.group(1).lower()
        return ToolSelection("database_query", inputs)

    match = re.search(
        r"\b(?:calculate|compute|evaluate)\s+(.+?)\s*[?.!]*$",
        text,
        re.I,
    ) or re.search(r"\bwhat is\s+([0-9.(\-].*?)\s*[?.!]*$", text, re.I)
    if match:
        expression = match.group(1).strip()
        if expression:
            return ToolSelection("calculator", {"expression": expression})
    if re.fullmatch(r"\s*[0-9\s()+\-*/%.]+", text) and re.search(r"[+\-*/%]", text):
        return ToolSelection("calculator", {"expression": text.strip()})

    match = re.search(
        r"\b(?:search(?:\s+the\s+web)?\s+for|web\s+search\s+for|research|look\s+up|find\s+information\s+about)\s+(.+)",
        text,
        re.I,
    )
    if not match:
        match = re.search(r"\b(?:latest|current)\s+(?:information\s+)?(?:on|about)\s+(.+)", text, re.I)
    if match:
        query = match.group(1).strip(" .?!")
        if query:
            return ToolSelection("web_research", {"query": query[:500]})
    return None
