from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


WorkflowType = Literal[
    "business_research",
    "task_planning_execution",
    "data_analysis",
]


class WorkflowRunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    workflow_type: WorkflowType
    objective: str = Field(min_length=8, max_length=4000)
    task_title: str | None = Field(default=None, min_length=1, max_length=200)
    task_description: str = Field(default="", max_length=2000)
    task_status: Literal["open", "in_progress", "completed", "cancelled"] = "open"
    idempotency_key: str | None = Field(default=None, min_length=1, max_length=128)

    @model_validator(mode="after")
    def task_workflow_requires_title(self) -> "WorkflowRunRequest":
        if self.workflow_type == "task_planning_execution" and not self.task_title:
            raise ValueError("task_title is required for task planning and execution.")
        return self


class WorkflowApprovalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approve", "reject"]
    note: str | None = Field(default=None, max_length=1000)


class WorkflowStepResponse(BaseModel):
    id: str
    step_key: str
    agent_id: str | None
    status: str
    attempt: int
    input: dict[str, Any]
    output: dict[str, Any] | None
    error: str | None
    started_at: datetime | None
    completed_at: datetime | None
    duration_ms: int | None


class WorkflowRunResponse(BaseModel):
    id: str
    workflow_type: WorkflowType
    definition_version: int
    objective: str
    task_title: str | None = None
    status: str
    created_by: str
    approved_by: str | None
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    error: str | None
    result: dict[str, Any] | None
    steps: list[WorkflowStepResponse] = Field(default_factory=list)


class DecisionResponse(BaseModel):
    id: str
    workflow_run_id: str
    recommendation: dict[str, Any]
    status: str
    outcome: str | None
    reviewed_by: str | None
    reviewed_at: datetime | None
    created_at: datetime
