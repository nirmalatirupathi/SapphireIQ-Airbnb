from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

AgentStatus = Literal["completed", "failed"]


class AgentResult(BaseModel):
    agent_id: str
    agent_name: str
    status: AgentStatus
    summary: str
    output: dict[str, Any]
    handoff_to: list[str]


class AgentDescriptor(BaseModel):
    id: str
    name: str
    responsibility: str
    status: Literal["active", "inactive"]
    execution_count: int
    last_activity: datetime | None


class AgentActivity(BaseModel):
    id: str
    workflow_id: str
    agent_id: str
    status: str
    input: dict[str, Any]
    output: dict[str, Any] | None
    error: str | None
    started_at: datetime
    completed_at: datetime | None


class WorkflowExecution(BaseModel):
    id: str
    conversation_id: str
    objective: str
    status: str
    result: dict[str, Any] | None
    error: str | None
    started_at: datetime
    completed_at: datetime | None
    activities: list[AgentActivity]


class ConversationSummary(BaseModel):
    id: str
    title: str
    turn_count: int
    created_at: datetime
    updated_at: datetime


class ConversationDetail(BaseModel):
    id: str
    title: str
    turn_count: int
    created_at: datetime
    updated_at: datetime
    messages: list[dict[str, Any]]


class LongTermMemory(BaseModel):
    id: str
    content: str
    category: str
    source: str
    conversation_id: str | None
    metadata: dict[str, Any]
    created_at: datetime
    relevance: float | None = None


class LongTermMemoryCreate(BaseModel):
    content: str = Field(min_length=1, max_length=10_000)
    category: Literal["knowledge"] = "knowledge"

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        content = value.strip()
        if not content:
            raise ValueError("Memory content cannot be blank.")
        return content


class MemorySearchResponse(BaseModel):
    memories: list[LongTermMemory]
