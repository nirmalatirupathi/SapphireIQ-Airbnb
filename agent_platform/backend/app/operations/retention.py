import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.memory.models import (
    AgentActivityRecord,
    ConversationRecord,
    ConversationTurnRecord,
    LongTermMemoryRecord,
    WorkflowExecutionRecord,
)
from app.security.tenancy import current_tenant_id
from app.tools.models import ToolExecutionRecord
from app.workflows.models import AutomationRunRecord

logger = logging.getLogger(__name__)


class RetentionService:
    def __init__(
        self, settings: Settings, session_factory: sessionmaker[Session]
    ) -> None:
        self._settings = settings
        self._session_factory = session_factory
        self.last_run: dict[str, Any] | None = None
        self.last_error: str | None = None

    def run_once(
        self,
        *,
        now: datetime | None = None,
        dry_run: bool | None = None,
    ) -> dict[str, Any]:
        current = now or datetime.now(timezone.utc)
        if current.tzinfo is None:
            raise ValueError("Retention run time must include a timezone.")
        is_dry_run = self._settings.retention_dry_run if dry_run is None else dry_run
        cutoffs = {
            "executions": current
            - timedelta(days=self._settings.execution_retention_days),
            "conversations": current
            - timedelta(days=self._settings.conversation_retention_days),
            "memories": current - timedelta(days=self._settings.memory_retention_days),
        }
        counts = {
            "automation_runs": 0,
            "agent_workflows": 0,
            "agent_activities": 0,
            "tool_executions": 0,
            "conversations": 0,
            "conversation_turns": 0,
            "long_term_memories": 0,
        }
        with self._session_factory() as session:
            tables = (
                AutomationRunRecord,
                WorkflowExecutionRecord,
                AgentActivityRecord,
                ToolExecutionRecord,
                ConversationRecord,
                LongTermMemoryRecord,
            )
            tenants: set[str] = set()
            for model in tables:
                tenant_column = model.__table__.c.tenant_id
                tenants.update(
                    tenant_id
                    for tenant_id in session.scalars(
                        select(tenant_column).distinct()
                    ).all()
                    if tenant_id
                )
            tenants.add(current_tenant_id())

            for tenant_id in sorted(tenants):
                counts["automation_runs"] += self._expire(
                    session,
                    AutomationRunRecord,
                    AutomationRunRecord.created_at < cutoffs["executions"],
                    tenant_id,
                    is_dry_run,
                )
                old_workflow_ids = session.scalars(
                    select(WorkflowExecutionRecord.id).where(
                        WorkflowExecutionRecord.tenant_id == tenant_id,
                        WorkflowExecutionRecord.started_at < cutoffs["executions"],
                    ).execution_options(include_all_tenants=True)
                ).all()
                old_conversation_ids = session.scalars(
                    select(ConversationRecord.id).where(
                        ConversationRecord.tenant_id == tenant_id,
                        ConversationRecord.updated_at < cutoffs["conversations"],
                    ).execution_options(include_all_tenants=True)
                ).all()
                all_expired_workflow_ids = set(old_workflow_ids)
                if old_conversation_ids:
                    all_expired_workflow_ids.update(
                        session.scalars(
                            select(WorkflowExecutionRecord.id).where(
                                WorkflowExecutionRecord.tenant_id == tenant_id,
                                WorkflowExecutionRecord.conversation_id.in_(
                                    old_conversation_ids
                                ),
                            ).execution_options(include_all_tenants=True)
                        ).all()
                    )
                counts["agent_activities"] += self._expire(
                    session,
                    AgentActivityRecord,
                    (AgentActivityRecord.started_at < cutoffs["executions"])
                    | (
                        AgentActivityRecord.workflow_id.in_(all_expired_workflow_ids)
                        if all_expired_workflow_ids
                        else False
                    ),
                    tenant_id,
                    is_dry_run,
                )
                counts["agent_workflows"] += self._expire(
                    session,
                    WorkflowExecutionRecord,
                    (WorkflowExecutionRecord.started_at < cutoffs["executions"])
                    | (
                        WorkflowExecutionRecord.id.in_(all_expired_workflow_ids)
                        if all_expired_workflow_ids
                        else False
                    ),
                    tenant_id,
                    is_dry_run,
                )
                counts["tool_executions"] += self._expire(
                    session,
                    ToolExecutionRecord,
                    ToolExecutionRecord.created_at < cutoffs["executions"],
                    tenant_id,
                    is_dry_run,
                )
                counts["long_term_memories"] += self._expire_memories(
                    session,
                    tenant_id,
                    cutoffs["memories"],
                    is_dry_run,
                )
                if old_conversation_ids:
                    counts["conversation_turns"] += int(
                        session.scalar(
                            select(func.count()).select_from(ConversationTurnRecord).where(
                                ConversationTurnRecord.tenant_id == tenant_id,
                                ConversationTurnRecord.conversation_id.in_(
                                    old_conversation_ids
                                ),
                            ).execution_options(include_all_tenants=True)
                        )
                        or 0
                    )
                    counts["conversations"] += self._expire(
                        session,
                        ConversationRecord,
                        ConversationRecord.id.in_(old_conversation_ids),
                        tenant_id,
                        is_dry_run,
                    )
            session.commit()

        result = {
            "completed_at": current.isoformat(),
            "dry_run": is_dry_run,
            "cutoffs": {key: value.isoformat() for key, value in cutoffs.items()},
            "records": counts,
            "total": sum(counts.values()),
        }
        self.last_run = result
        self.last_error = None
        logger.info(
            "Retention cleanup completed",
            extra={"retention_dry_run": is_dry_run, "retention_counts": counts},
        )
        return result

    @classmethod
    def _expire(
        cls,
        session: Session,
        model: type,
        cutoff_clause: Any,
        tenant_id: str,
        dry_run: bool,
    ) -> int:
        count = int(
            session.scalar(
                select(func.count()).select_from(model).where(
                    model.tenant_id == tenant_id, cutoff_clause
                ).execution_options(include_all_tenants=True)
            )
            or 0
        )
        if count and not dry_run:
            session.execute(
                delete(model).where(model.tenant_id == tenant_id, cutoff_clause)
            )
        return count

    def _expire_memories(
        self,
        session: Session,
        tenant_id: str,
        cutoff: datetime,
        dry_run: bool,
    ) -> int:
        ids = session.scalars(
            select(LongTermMemoryRecord.id).where(
                LongTermMemoryRecord.tenant_id == tenant_id,
                LongTermMemoryRecord.created_at < cutoff,
            ).execution_options(include_all_tenants=True)
        ).all()
        if ids and not dry_run:
            if session.get_bind().dialect.name == "sqlite":
                for memory_id in ids:
                    session.connection().exec_driver_sql(
                        "DELETE FROM long_term_vectors WHERE memory_id = ? AND tenant_id = ?",
                        (memory_id, tenant_id),
                    )
            session.execute(
                delete(LongTermMemoryRecord).where(
                    LongTermMemoryRecord.id.in_(ids),
                    LongTermMemoryRecord.tenant_id == tenant_id,
                )
            )
        return len(ids)
