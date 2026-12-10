from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError

from app.tools.registry import ToolRegistry, UnknownToolError
from app.security.oidc import require_approver
from app.tools.schemas import (
    ToolDescription,
    ToolApprovalRequest,
    ToolExecutionRequest,
    ToolExecutionResponse,
)

router = APIRouter(prefix="/api/tools", tags=["tools"])


def _registry(request: Request) -> ToolRegistry:
    return request.app.state.tool_registry


@router.get("", response_model=list[ToolDescription])
async def list_tools(request: Request) -> list[ToolDescription]:
    return _registry(request).descriptions()


@router.post("/{tool_name}/execute", response_model=ToolExecutionResponse)
async def execute_tool(
    tool_name: str,
    payload: ToolExecutionRequest,
    request: Request,
    response: Response,
) -> ToolExecutionResponse:
    try:
        result = await _registry(request).execute(tool_name, payload.input)
        if result.status == "pending_approval":
            response.status_code = status.HTTP_202_ACCEPTED
        return result
    except UnknownToolError:
        raise HTTPException(status_code=404, detail=f"Unknown tool '{tool_name}'.") from None
    except ValidationError as exc:
        raise HTTPException(
            status_code=422,
            detail=jsonable_encoder(exc.errors(include_input=False)),
        ) from None


@router.post(
    "/executions/{execution_id}/approval",
    response_model=ToolExecutionResponse,
)
async def decide_tool_approval(
    execution_id: str,
    payload: ToolApprovalRequest,
    request: Request,
) -> ToolExecutionResponse:
    require_approver(request, request.app.state.settings)
    try:
        return await _registry(request).approve_execution(
            execution_id,
            payload.decision,
            request.state.principal.subject,
            payload.note,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/executions", response_model=list[ToolExecutionResponse])
async def list_executions(
    request: Request,
    limit: int = Query(default=50, ge=1, le=100),
) -> list[ToolExecutionResponse]:
    return _registry(request).history(limit)
