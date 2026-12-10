from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.schemas.coordination import AgentResult
from app.tools.schemas import ToolExecutionResponse


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=10_000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=10_000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=40)
    conversation_id: UUID | None = None

    @field_validator("message")
    @classmethod
    def message_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message cannot be blank.")
        return value

    @field_validator("history")
    @classmethod
    def history_messages_must_not_be_blank(
        cls, value: list[ChatMessage]
    ) -> list[ChatMessage]:
        for item in value:
            item.content = item.content.strip()
            if not item.content:
                raise ValueError("Conversation history cannot contain blank messages.")
        return value


class ChatResponse(BaseModel):
    reply: str
    agent_name: str
    provider: str
    tool_executions: list[ToolExecutionResponse] = Field(default_factory=list)
    conversation_id: UUID
    execution_id: UUID
    workflow_status: str
    agent_results: list[AgentResult]


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    provider: str
    agent_name: str
    agent_count: int = 1
