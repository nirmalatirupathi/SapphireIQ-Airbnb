from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CalculatorInput(ToolInput):
    expression: str = Field(min_length=1, max_length=300)


class CalculatorOutput(BaseModel):
    expression: str
    result: float
    formatted_result: str


class WebResearchInput(ToolInput):
    query: str = Field(min_length=2, max_length=500)
    max_results: int = Field(default=5, ge=1, le=10)


class ResearchItem(BaseModel):
    title: str
    url: str
    content: str
    score: float | None = None


class WebResearchOutput(BaseModel):
    query: str
    answer: str | None = None
    results: list[ResearchItem]


class DatabaseQueryInput(ToolInput):
    resource: Literal["tasks"] = "tasks"
    action: Literal["list", "count"] = "list"
    status: Literal["open", "in_progress", "completed", "cancelled"] | None = None
    limit: int = Field(default=20, ge=1, le=100)


class DatabaseQueryOutput(BaseModel):
    resource: Literal["tasks"] = "tasks"
    action: Literal["list", "count"]
    count: int
    records: list[dict[str, str]] = Field(default_factory=list)


class WeatherInput(ToolInput):
    location: str = Field(min_length=2, max_length=120)


class WeatherOutput(BaseModel):
    location: str
    condition: str
    temperature_c: float
    feels_like_c: float
    humidity: int
    wind_kph: float


class EnterpriseTaskInput(ToolInput):
    action: Literal["create", "get", "update"]
    task_id: str | None = Field(default=None, min_length=1, max_length=36)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    status: Literal["open", "in_progress", "completed", "cancelled"] | None = None
    idempotency_key: str | None = Field(default=None, min_length=1, max_length=128)

    @model_validator(mode="after")
    def validate_action_fields(self) -> "EnterpriseTaskInput":
        if self.title is not None and not self.title.strip():
            raise ValueError("title cannot be blank.")
        if self.description is not None and len(self.description) > 2000:
            raise ValueError("description cannot exceed 2000 characters.")
        if self.action == "create":
            if self.title is None:
                raise ValueError("title is required to create a task.")
            if self.task_id is not None or self.status is not None:
                raise ValueError("task_id and status are not accepted when creating a task.")
        elif self.action == "get":
            if self.task_id is None:
                raise ValueError("task_id is required to retrieve a task.")
            if (
                self.title is not None
                or self.description is not None
                or self.status is not None
                or self.idempotency_key is not None
            ):
                raise ValueError("get only accepts action and task_id.")
        else:
            if self.task_id is None:
                raise ValueError("task_id is required to update a task.")
            if self.title is None and self.description is None and self.status is None:
                raise ValueError("Provide at least one field to update.")
            if self.idempotency_key is not None:
                raise ValueError("idempotency_key is only accepted when creating a task.")
        return self


class BusinessTaskOutput(BaseModel):
    id: str
    title: str
    description: str
    status: str
    created_at: str
    updated_at: str


class EnterpriseTaskOutput(BaseModel):
    action: Literal["create", "get", "update"]
    task: BusinessTaskOutput | None


class ToolExecutionRequest(ToolInput):
    input: dict[str, object] = Field(default_factory=dict)


class ToolApprovalRequest(ToolInput):
    decision: Literal["approve", "reject"]
    note: str | None = Field(default=None, max_length=1000)


class ToolExecutionResponse(BaseModel):
    id: str
    tool_name: str
    status: Literal["success", "failed", "unavailable", "pending_approval", "rejected", "processing"]
    input: dict[str, object]
    output: dict[str, object] | list[object] | None
    error: str | None
    duration_ms: int
    attempts: int
    created_at: str


class ToolDescription(BaseModel):
    name: str
    description: str
    status: Literal["available", "unavailable"]
    status_message: str | None
    input_schema: dict[str, object]
