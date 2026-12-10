from fastapi import APIRouter, HTTPException, Query, Request

from app.agents.catalog import AGENT_CATALOG
from app.memory.store import MemoryStore
from app.schemas.coordination import AgentActivity, AgentDescriptor, WorkflowExecution

router = APIRouter(prefix="/api/agents", tags=["agents"])


@router.get("", response_model=list[AgentDescriptor])
def list_agents(request: Request) -> list[AgentDescriptor]:
    memory: MemoryStore = request.app.state.memory_store
    statistics = memory.agent_statistics()
    result = []
    for agent in AGENT_CATALOG:
        stats = statistics.get(agent["id"], {})
        result.append(
            AgentDescriptor(
                **agent,
                status="active",
                execution_count=stats.get("execution_count", 0),
                last_activity=stats.get("last_activity"),
            )
        )
    return result


@router.get("/activity", response_model=list[AgentActivity])
def list_activity(
    request: Request,
    limit: int = Query(default=100, ge=1, le=500),
) -> list[AgentActivity]:
    memory: MemoryStore = request.app.state.memory_store
    return [
        AgentActivity.model_validate(item)
        for item in memory.list_agent_activity(limit=limit)
    ]


@router.get("/executions", response_model=list[WorkflowExecution])
def list_executions(
    request: Request,
    limit: int = Query(default=20, ge=1, le=100),
) -> list[WorkflowExecution]:
    memory: MemoryStore = request.app.state.memory_store
    return [
        WorkflowExecution.model_validate(item)
        for item in memory.list_workflows(limit=limit)
    ]


@router.get("/executions/{execution_id}", response_model=WorkflowExecution)
def get_execution(execution_id: str, request: Request) -> WorkflowExecution:
    memory: MemoryStore = request.app.state.memory_store
    execution = memory.get_workflow(execution_id)
    if execution is None:
        raise HTTPException(status_code=404, detail="Workflow execution was not found.")
    return WorkflowExecution.model_validate(execution)
