import logging
import time
import asyncio
from collections import deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import uuid4

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api.chat import router as chat_router
from app.api.agents import router as agents_router
from app.api.memory import router as memory_router
from app.api.tools import router as tools_router
from app.api.workflows import router as workflows_router
from app.agents.orchestrator import AgentCoordinator
from app.core.config import Settings, get_settings
from app.db import create_database, initialize_database
from app.memory.store import MemoryStore
from app.operations.backup import BackupService
from app.operations.retention import RetentionService
from app.security.oidc import tenant_auth_middleware
from app.schemas.chat import HealthResponse
from app.services.llm import LLMProvider, ProviderError, build_llm_provider
from app.tools.registry import ToolRegistry
from app.workflows.service import WorkflowService
from sqlalchemy import text

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger(__name__)


def create_app(
    settings: Settings | None = None,
    provider: LLMProvider | None = None,
    tool_transport: httpx.AsyncBaseTransport | None = None,
) -> FastAPI:
    configured_settings = settings or get_settings()
    configured_provider = provider or build_llm_provider(configured_settings)
    database_engine, session_factory = create_database(configured_settings)
    initialize_database(database_engine)
    retention_service = RetentionService(configured_settings, session_factory)
    backup_service = BackupService(configured_settings, database_engine)

    async def run_periodic(operation, interval_seconds: int, operation_name: str) -> None:
        while True:
            await asyncio.sleep(interval_seconds)
            operation_task = asyncio.create_task(asyncio.to_thread(operation))
            try:
                await asyncio.shield(operation_task)
            except asyncio.CancelledError:
                try:
                    await operation_task
                except Exception:
                    logger.exception(
                        "Scheduled %s operation failed during shutdown",
                        operation_name,
                    )
                raise
            except Exception:
                if operation_name == "retention cleanup":
                    retention_service.last_error = (
                        "Scheduled cleanup failed; inspect server logs."
                    )
                elif operation_name == "database backup":
                    backup_service.last_error = (
                        "Scheduled backup failed; inspect server logs."
                    )
                logger.exception("Scheduled %s operation failed", operation_name)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        recovered_runs = application.state.workflow_service.recover_interrupted_runs()
        try:
            retention_service.last_run = await asyncio.to_thread(
                retention_service.run_once
            )
        except Exception:
            retention_service.last_error = (
                "Initial cleanup failed; inspect server logs."
            )
            logger.exception("Initial retention cleanup failed")
        if configured_settings.environment == "production":
            try:
                backup_service.create_backup()
            except Exception:
                backup_service.last_error = (
                    "Initial backup failed; inspect server logs."
                )
                logger.exception("Initial production database backup failed")
        retention_task = asyncio.create_task(
            run_periodic(
                retention_service.run_once,
                configured_settings.retention_interval_hours * 3600,
                "retention cleanup",
            )
        )
        backup_task = asyncio.create_task(
            run_periodic(
                backup_service.create_backup,
                configured_settings.backup_interval_hours * 3600,
                "database backup",
            )
        )
        logger.info(
            "Starting %s with %s LLM provider; recovered %s interrupted workflow(s)",
            configured_settings.app_name,
            configured_provider.name,
            recovered_runs,
        )
        try:
            yield
        finally:
            retention_task.cancel()
            backup_task.cancel()
            await asyncio.gather(
                retention_task, backup_task, return_exceptions=True
            )
            database_engine.dispose()
            logger.info("Shutting down %s", configured_settings.app_name)

    application = FastAPI(
        title=configured_settings.app_name,
        version="0.1.0",
        description="AI agent chat with validated and monitored enterprise tools.",
        lifespan=lifespan,
    )
    application.state.llm_provider = configured_provider
    application.state.settings = configured_settings
    application.state.retention_service = retention_service
    application.state.backup_service = backup_service
    application.state.tool_registry = ToolRegistry(
        configured_settings, session_factory, tool_transport
    )
    application.state.session_factory = session_factory
    application.state.memory_store = MemoryStore(session_factory)
    application.state.request_metrics = deque(maxlen=5000)
    application.state.coordinator = AgentCoordinator(
        configured_provider,
        application.state.tool_registry,
        application.state.memory_store,
    )
    application.state.workflow_service = WorkflowService(
        session_factory,
        configured_provider,
        application.state.tool_registry,
        application.state.memory_store,
        configured_settings,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=configured_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["*"],
    )
    if configured_settings.environment == "production":
        application.add_middleware(
            TrustedHostMiddleware,
            allowed_hosts=configured_settings.allowed_hosts,
        )

    @application.middleware("http")
    async def request_security_and_metrics(request: Request, call_next):
        started = time.perf_counter()
        request_id = request.headers.get("x-request-id") or str(uuid4())
        try:
            response = await tenant_auth_middleware(
                request,
                call_next,
                configured_settings,
            )
        except HTTPException as exc:
            response = JSONResponse(
                status_code=exc.status_code,
                content={"detail": exc.detail},
                headers=exc.headers,
            )
        except Exception:
            logger.exception("Request %s failed before route completion", request_id)
            response = JSONResponse(
                status_code=500,
                content={"detail": "The request could not be completed."},
            )
        duration_ms = max(0.0, (time.perf_counter() - started) * 1000)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Process-Time-Ms"] = f"{duration_ms:.3f}"
        application.state.request_metrics.append(
            {
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "duration_ms": duration_ms,
            }
        )
        return response

    @application.get("/api/health", response_model=HealthResponse, tags=["health"])
    async def health() -> HealthResponse:
        return HealthResponse(
            status="ok",
            service=configured_settings.app_name,
            provider=configured_provider.name,
            agent_name="Agent Coordination System",
            agent_count=4,
        )

    @application.get("/api/health/ready", tags=["health"])
    def readiness() -> dict[str, str]:
        with session_factory() as session:
            session.execute(text("SELECT 1"))
        return {"status": "ready", "database": database_engine.dialect.name}

    @application.get("/api/settings", tags=["settings"])
    def runtime_settings() -> dict[str, object]:
        return {
            "environment": configured_settings.environment,
            "auth_mode": configured_settings.auth_mode,
            "oidc_roles_claim": configured_settings.oidc_roles_claim,
            "oidc_approver_role": configured_settings.oidc_approver_role,
            "llm_provider": configured_provider.name,
            "openai_key_configured": configured_settings.openai_api_key is not None,
            "database_backend": database_engine.dialect.name,
            "workflow_timeout_seconds": configured_settings.workflow_timeout_seconds,
            "workflow_max_concurrency_per_process": configured_settings.workflow_max_concurrency,
            "cors_origins": configured_settings.cors_origins,
            "search_configured": configured_settings.search_api_key is not None,
            "weather_configured": configured_settings.weather_api_key is not None,
            "execution_retention_days": configured_settings.execution_retention_days,
            "conversation_retention_days": configured_settings.conversation_retention_days,
            "memory_retention_days": configured_settings.memory_retention_days,
            "retention_interval_hours": configured_settings.retention_interval_hours,
            "retention_dry_run": configured_settings.retention_dry_run,
            "backup_interval_hours": configured_settings.backup_interval_hours,
            "backup_timeout_seconds": configured_settings.backup_timeout_seconds,
            "backup_retention_days": configured_settings.backup_retention_days,
            "backup_directory": configured_settings.backup_directory,
        }

    @application.get("/api/operations/status", tags=["operations"])
    def operations_status() -> dict[str, object]:
        return {
            "retention_last_run": retention_service.last_run,
            "retention_last_error": retention_service.last_error,
            "last_backup": backup_service.last_backup,
            "backup_last_error": backup_service.last_error,
            "retention_mode": "error"
            if retention_service.last_error
            else "dry_run"
            if configured_settings.retention_dry_run
            else "enforcing"
            if retention_service.last_run
            else "starting",
            "backup_interval_hours": configured_settings.backup_interval_hours,
            "backup_retention_days": configured_settings.backup_retention_days,
        }

    @application.get("/api/monitoring/request-metrics", tags=["monitoring"])
    def request_metrics() -> dict[str, object]:
        samples = list(application.state.request_metrics)
        durations = [item["duration_ms"] for item in samples]
        return {
            "source": "current-process bounded sample; not durable or cross-worker",
            "sample_count": len(samples),
            "average_duration_ms": (
                round(sum(durations) / len(durations), 3) if durations else None
            ),
            "recent": samples[-100:],
        }

    @application.exception_handler(ProviderError)
    async def provider_error_handler(
        _: Request, exc: ProviderError
    ) -> JSONResponse:
        logger.exception("Agent provider request failed", exc_info=exc)
        return JSONResponse(
            status_code=502,
            content={"detail": str(exc)},
        )

    @application.exception_handler(Exception)
    async def unexpected_error_handler(
        _: Request, exc: Exception
    ) -> JSONResponse:
        logger.exception("Unhandled API error", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "The agent could not complete this request."},
        )

    application.include_router(chat_router)
    application.include_router(tools_router)
    application.include_router(agents_router)
    application.include_router(memory_router)
    application.include_router(workflows_router)
    return application


app = create_app()
