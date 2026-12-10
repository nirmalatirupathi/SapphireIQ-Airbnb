from fastapi import APIRouter, HTTPException, Query, Request, Response, status

from app.workflows.schemas import (
    DecisionResponse,
    WorkflowApprovalRequest,
    WorkflowRunRequest,
    WorkflowRunResponse,
)
from app.workflows.service import WorkflowService
from app.security.oidc import require_approver

router = APIRouter(tags=["workflows"])


def _service(request: Request) -> WorkflowService:
    return request.app.state.workflow_service


def _actor(request: Request) -> str:
    return request.state.principal.subject


@router.get("/api/workflows/templates")
def list_workflow_templates(request: Request) -> list[dict]:
    return _service(request).templates()


@router.post(
    "/api/workflows/runs",
    response_model=WorkflowRunResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_workflow_run(
    payload: WorkflowRunRequest,
    request: Request,
    response: Response,
) -> dict:
    try:
        result = await _service(request).create_run(payload, _actor(request))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    response.status_code = (
        status.HTTP_202_ACCEPTED
        if result["status"] in {"awaiting_approval", "running", "queued"}
        else status.HTTP_201_CREATED
    )
    return result


@router.get("/api/workflows/runs", response_model=list[WorkflowRunResponse])
def list_workflow_runs(
    request: Request,
    limit: int = Query(default=50, ge=1, le=200),
) -> list[dict]:
    return _service(request).list_runs(limit=limit)


@router.get(
    "/api/workflows/runs/{run_id}",
    response_model=WorkflowRunResponse,
)
def get_workflow_run(run_id: str, request: Request) -> dict:
    try:
        return _service(request).get_run(run_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post(
    "/api/workflows/runs/{run_id}/approval",
    response_model=WorkflowRunResponse,
)
async def decide_workflow_approval(
    run_id: str,
    payload: WorkflowApprovalRequest,
    request: Request,
) -> dict:
    require_approver(request, request.app.state.settings)
    try:
        return await _service(request).decide(
            run_id, payload.decision, _actor(request), payload.note
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post(
    "/api/workflows/runs/{run_id}/retry",
    response_model=WorkflowRunResponse,
)
async def retry_workflow_run(run_id: str, request: Request) -> dict:
    try:
        return await _service(request).retry_run(run_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post(
    "/api/workflows/runs/{run_id}/cancel",
    response_model=WorkflowRunResponse,
)
async def cancel_workflow_run(run_id: str, request: Request) -> dict:
    try:
        return await _service(request).cancel(run_id, _actor(request))
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/api/decisions", response_model=list[DecisionResponse])
def list_decisions(
    request: Request,
    limit: int = Query(default=50, ge=1, le=200),
) -> list[dict]:
    return _service(request).list_decisions(limit=limit)


@router.get("/api/analytics/overview")
def analytics_overview(request: Request) -> dict:
    return _service(request).analytics()
