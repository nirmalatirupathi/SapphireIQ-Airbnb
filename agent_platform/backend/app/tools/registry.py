import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from datetime import datetime, timezone
from typing import Any, Literal
from uuid import uuid4

import httpx
from pydantic import BaseModel, ValidationError
from sqlalchemy import desc, select, update
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.tools.calculator import calculate
from app.tools.database_query import query_tasks
from app.tools.enterprise_tasks import manage_task
from app.tools.external import RetryableToolError, ToolUnavailable
from app.tools.models import ToolExecutionRecord
from app.tools.schemas import (
    CalculatorInput,
    CalculatorOutput,
    DatabaseQueryInput,
    DatabaseQueryOutput,
    EnterpriseTaskInput,
    EnterpriseTaskOutput,
    ToolDescription,
    ToolExecutionResponse,
    WeatherInput,
    WeatherOutput,
    WebResearchInput,
    WebResearchOutput,
)
from app.tools.weather import WeatherTool
from app.tools.web_research import WebResearchTool

logger = logging.getLogger(__name__)
ToolHandler = Callable[[BaseModel], Awaitable[BaseModel]]
ExecutionStatus = Literal["success", "failed", "unavailable"]


class UnknownToolError(LookupError):
    pass


class ToolRegistry:
    def __init__(
        self,
        settings: Settings,
        session_factory: sessionmaker[Session],
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings
        self._session_factory = session_factory
        self._research = WebResearchTool(settings, transport)
        self._weather = WeatherTool(settings, transport)
        self._definitions: dict[
            str, tuple[str, type[BaseModel], type[BaseModel], ToolHandler, bool]
        ] = {
            "calculator": (
                "Safely evaluates arithmetic expressions and returns a numeric result.",
                CalculatorInput,
                CalculatorOutput,
                self._calculator,
                False,
            ),
            "web_research": (
                "Searches the web through the configured Tavily-compatible search API.",
                WebResearchInput,
                WebResearchOutput,
                self._web_research,
                True,
            ),
            "database_query": (
                "Reads permitted business-task records using structured filters; arbitrary SQL is never accepted.",
                DatabaseQueryInput,
                DatabaseQueryOutput,
                self._database_query,
                False,
            ),
            "weather": (
                "Retrieves current weather through Open-Meteo geocoding and forecast APIs.",
                WeatherInput,
                WeatherOutput,
                self._weather_lookup,
                True,
            ),
            "enterprise_task": (
                "Creates, retrieves, and updates simulated business tasks in the application database.",
                EnterpriseTaskInput,
                EnterpriseTaskOutput,
                self._enterprise_task,
                False,
            ),
        }

    async def _calculator(self, payload: BaseModel) -> BaseModel:
        assert isinstance(payload, CalculatorInput)
        return calculate(payload)

    async def _web_research(self, payload: BaseModel) -> BaseModel:
        assert isinstance(payload, WebResearchInput)
        return await self._research.execute(payload)

    async def _database_query(self, payload: BaseModel) -> BaseModel:
        assert isinstance(payload, DatabaseQueryInput)
        return await asyncio.to_thread(query_tasks, payload, self._session_factory)

    async def _weather_lookup(self, payload: BaseModel) -> BaseModel:
        assert isinstance(payload, WeatherInput)
        return await self._weather.execute(payload)

    async def _enterprise_task(self, payload: BaseModel) -> BaseModel:
        assert isinstance(payload, EnterpriseTaskInput)
        return await asyncio.to_thread(manage_task, payload, self._session_factory)

    def descriptions(self) -> list[ToolDescription]:
        descriptions = []
        for name, (description, input_model, _, _, _) in self._definitions.items():
            available, status_message = self._availability(name)
            descriptions.append(
                ToolDescription(
                    name=name,
                    description=description,
                    status="available" if available else "unavailable",
                    status_message=status_message,
                    input_schema=input_model.model_json_schema(),
                )
            )
        return descriptions

    def _availability(self, name: str) -> tuple[bool, str | None]:
        if name == "web_research" and not self._research.available:
            return False, "Configure AGENT_SEARCH_API_KEY to enable web research."
        return True, None

    async def execute(
        self,
        name: str,
        payload: dict[str, Any],
        *,
        allow_mutations: bool = False,
    ) -> ToolExecutionResponse:
        definition = self._definitions.get(name)
        if definition is None:
            raise UnknownToolError(name)
        description, input_model, output_model, handler, retryable = definition
        del description
        validated_input = input_model.model_validate(payload)
        execution_id = str(uuid4())
        mutation = (
            name == "enterprise_task"
            and isinstance(validated_input, EnterpriseTaskInput)
            and validated_input.action in {"create", "update"}
        )
        if mutation and not allow_mutations:
            message = "Human approval is required before this task mutation can execute."
            created_at = self._record(
                execution_id=execution_id,
                tool_name=name,
                status="pending_approval",
                payload=validated_input.model_dump(mode="json"),
                output=None,
                error=message,
                duration_ms=0,
                attempts=0,
            )
            return ToolExecutionResponse(
                id=execution_id,
                tool_name=name,
                status="pending_approval",
                input=validated_input.model_dump(mode="json"),
                output=None,
                error=message,
                duration_ms=0,
                attempts=0,
                created_at=created_at,
            )
        started = time.perf_counter()
        status: ExecutionStatus = "success"
        result: dict[str, Any] | list[Any] | None = None
        error = None
        attempts = 0
        available, status_message = self._availability(name)
        try:
            if not available:
                raise ToolUnavailable(status_message or "This tool is not configured.")
            max_attempts = 3 if retryable else 1
            async with asyncio.timeout(self._settings.tool_timeout_seconds):
                for attempt in range(max_attempts):
                    attempts = attempt + 1
                    try:
                        output = await handler(validated_input)
                        result = output_model.model_validate(output).model_dump(mode="json")
                        break
                    except RetryableToolError:
                        if not retryable or attempt + 1 == max_attempts:
                            raise ToolUnavailable(
                                "The external provider is unavailable."
                            ) from None
                        await asyncio.sleep(0.1 * (attempt + 1))
            if result is None:
                raise RuntimeError("Tool returned no output.")
        except ToolUnavailable as exc:
            status = "unavailable"
            error = str(exc)
            logger.warning("Tool %s is unavailable: %s", name, error)
        except TimeoutError:
            status = "failed"
            error = f"Tool execution exceeded the {self._settings.tool_timeout_seconds:g}s timeout."
            logger.warning(
                "Tool %s timed out after %s seconds",
                name,
                self._settings.tool_timeout_seconds,
            )
        except Exception as exc:
            status = "failed"
            if isinstance(exc, ValidationError):
                error = "Tool returned output that did not match its schema."
                logger.warning("Tool %s output failed schema validation", name)
            elif isinstance(exc, (ValueError, LookupError)):
                error = str(exc)
                logger.warning("Tool %s failed: %s", name, error)
            else:
                error = "Tool execution failed. Check server logs for details."
                logger.exception("Tool %s execution failed", name)

        duration_ms = max(0, round((time.perf_counter() - started) * 1000))
        created_at = self._record(
            execution_id=execution_id,
            tool_name=name,
            status=status,
            payload=validated_input.model_dump(mode="json"),
            output=result,
            error=error,
            duration_ms=duration_ms,
            attempts=attempts,
        )
        return ToolExecutionResponse(
            id=execution_id,
            tool_name=name,
            status=status,
            input=validated_input.model_dump(mode="json"),
            output=result,
            error=error,
            duration_ms=duration_ms,
            attempts=attempts,
            created_at=created_at,
        )

    async def approve_execution(
        self, execution_id: str, decision: str, actor_id: str, note: str | None = None
    ) -> ToolExecutionResponse:
        with self._session_factory() as session:
            record = session.scalar(
                select(ToolExecutionRecord).where(ToolExecutionRecord.id == execution_id)
            )
            if record is None:
                raise LookupError("Tool execution was not found.")
            if record.status != "pending_approval":
                raise ValueError("This tool execution is not waiting for approval.")
            if decision == "reject":
                record.status = "rejected"
                record.error = note or "The requested mutation was rejected."
                record.approved_by = actor_id
                record.approved_at = datetime.now(timezone.utc)
                session.commit()
                return ToolExecutionResponse(
                    id=record.id,
                    tool_name=record.tool_name,
                    status="rejected",
                    input=record.input_data,
                    output=None,
                    error=record.error,
                    duration_ms=record.duration_ms,
                    attempts=record.attempts,
                    created_at=self._iso_created_at(record.created_at),
                )
            claimed = session.execute(
                update(ToolExecutionRecord)
                .where(
                    ToolExecutionRecord.id == execution_id,
                    ToolExecutionRecord.tenant_id == record.tenant_id,
                    ToolExecutionRecord.status == "pending_approval",
                )
                .values(status="processing")
            )
            if claimed.rowcount != 1:
                session.rollback()
                raise ValueError("This tool execution has already been resolved.")
            payload = dict(record.input_data)
            if payload.get("action") == "create":
                payload["idempotency_key"] = f"tool-execution:{execution_id}"
            session.commit()
        try:
            result = await self.execute(
                "enterprise_task", payload, allow_mutations=True
            )
        except Exception:
            with self._session_factory() as session:
                record = session.get(ToolExecutionRecord, execution_id)
                if record:
                    record.status = "failed"
                    record.error = "The approved task mutation failed; inspect execution history."
                    record.approved_by = actor_id
                    record.approved_at = datetime.now(timezone.utc)
                    session.commit()
            raise
        with self._session_factory() as session:
            record = session.get(ToolExecutionRecord, execution_id)
            if record:
                record.status = result.status
                record.output_data = result.output
                record.error = result.error
                record.duration_ms = result.duration_ms
                record.attempts = result.attempts
                record.approved_by = actor_id
                record.approved_at = datetime.now(timezone.utc)
                session.commit()
        return ToolExecutionResponse(
            id=execution_id,
            tool_name="enterprise_task",
            status=result.status,
            input=payload,
            output=result.output,
            error=result.error,
            duration_ms=result.duration_ms,
            attempts=result.attempts,
            created_at=result.created_at,
        )

    @staticmethod
    def _iso_created_at(created_at: datetime) -> str:
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        return created_at.astimezone(timezone.utc).isoformat()

    def _record(
        self,
        *,
        execution_id: str,
        tool_name: str,
        status: str,
        payload: dict[str, Any],
        output: dict[str, Any] | list[Any] | None,
        error: str | None,
        duration_ms: int,
        attempts: int,
    ) -> str:
        with self._session_factory() as session:
            record = ToolExecutionRecord(
                id=execution_id,
                tool_name=tool_name,
                status=status,
                input_data=payload,
                output_data=output,
                error=error,
                duration_ms=duration_ms,
                attempts=attempts,
            )
            session.add(record)
            session.commit()
            created_at = record.created_at
            if created_at.tzinfo is None:
                created_at = created_at.replace(tzinfo=timezone.utc)
            return created_at.astimezone(timezone.utc).isoformat()

    def history(self, limit: int = 50) -> list[ToolExecutionResponse]:
        with self._session_factory() as session:
            records = session.scalars(
                select(ToolExecutionRecord)
                .order_by(desc(ToolExecutionRecord.created_at))
                .limit(limit)
            )
            result = []
            for record in records:
                result.append(
                    ToolExecutionResponse(
                        id=record.id,
                        tool_name=record.tool_name,
                        status=record.status,
                        input=record.input_data,
                        output=record.output_data,
                        error=record.error,
                        duration_ms=record.duration_ms,
                        attempts=record.attempts,
                        created_at=self._iso_created_at(record.created_at),
                    )
                )
            return result
