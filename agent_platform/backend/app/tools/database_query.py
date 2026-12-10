from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from app.tools.models import BusinessTask
from app.tools.schemas import DatabaseQueryInput, DatabaseQueryOutput


def query_tasks(
    payload: DatabaseQueryInput, session_factory: sessionmaker
) -> DatabaseQueryOutput:
    statement = select(BusinessTask)
    count_statement = select(func.count()).select_from(BusinessTask)
    if payload.status:
        statement = statement.where(BusinessTask.status == payload.status)
        count_statement = count_statement.where(BusinessTask.status == payload.status)
    with session_factory() as session:
        count = session.scalar(count_statement) or 0
        records: list[dict[str, str]] = []
        if payload.action == "list":
            rows = session.scalars(
                statement.order_by(BusinessTask.created_at.desc()).limit(payload.limit)
            )
            records = [
                {
                    "id": task.id,
                    "title": task.title,
                    "description": task.description,
                    "status": task.status,
                }
                for task in rows
            ]
    return DatabaseQueryOutput(action=payload.action, count=count, records=records)
