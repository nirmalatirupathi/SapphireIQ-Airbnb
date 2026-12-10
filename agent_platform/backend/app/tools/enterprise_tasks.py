from datetime import timezone

from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app.tools.models import BusinessTask, utc_now
from app.tools.schemas import (
    BusinessTaskOutput,
    EnterpriseTaskInput,
    EnterpriseTaskOutput,
)


def _serialize_task(task: BusinessTask) -> BusinessTaskOutput:
    created_at = task.created_at
    updated_at = task.updated_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    if updated_at.tzinfo is None:
        updated_at = updated_at.replace(tzinfo=timezone.utc)
    return BusinessTaskOutput(
        id=task.id,
        title=task.title,
        description=task.description,
        status=task.status,
        created_at=created_at.astimezone(timezone.utc).isoformat(),
        updated_at=updated_at.astimezone(timezone.utc).isoformat(),
    )


def manage_task(
    payload: EnterpriseTaskInput, session_factory: sessionmaker
) -> EnterpriseTaskOutput:
    with session_factory() as session:
        task: BusinessTask | None = None
        if payload.action == "create":
            if payload.idempotency_key:
                task = session.scalar(
                    select(BusinessTask).where(
                        BusinessTask.idempotency_key == payload.idempotency_key
                    )
                )
            if task is None:
                task = BusinessTask(
                    title=payload.title.strip(),
                    description=(payload.description or "").strip(),
                    status="open",
                    idempotency_key=payload.idempotency_key,
                )
                session.add(task)
        else:
            task = session.scalar(
                select(BusinessTask).where(BusinessTask.id == payload.task_id)
            )
            if task is None:
                raise LookupError(f"Task '{payload.task_id}' was not found.")
            if payload.action == "update":
                if payload.title is not None:
                    task.title = payload.title.strip()
                if payload.description is not None:
                    task.description = payload.description.strip()
                if payload.status is not None:
                    task.status = payload.status
                task.updated_at = utc_now()
        session.commit()
        session.refresh(task)
        return EnterpriseTaskOutput(action=payload.action, task=_serialize_task(task))
