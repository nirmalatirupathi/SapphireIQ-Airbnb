import struct
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.memory.embeddings import DIMENSIONS, embed_text
from app.memory.models import (
    AgentActivityRecord,
    ConversationRecord,
    ConversationTurnRecord,
    LongTermMemoryRecord,
    WorkflowExecutionRecord,
)
from app.security.tenancy import current_tenant_id


def _vector_bytes(vector: list[float]) -> bytes:
    return struct.pack(f"<{DIMENSIONS}f", *vector)


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


class MemoryStore:
    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def ensure_conversation(self, conversation_id: str, title: str) -> None:
        with self._session_factory() as session:
            conversation = session.get(ConversationRecord, conversation_id)
            if conversation is None:
                session.add(ConversationRecord(id=conversation_id, title=title[:200]))
            elif conversation.title == "New conversation":
                conversation.title = title[:200]
            session.commit()

    def append_turn(self, conversation_id: str, role: str, content: str) -> None:
        with self._session_factory() as session:
            position = session.scalar(
                select(func.max(ConversationTurnRecord.position)).where(
                    ConversationTurnRecord.conversation_id == conversation_id
                )
            )
            session.add(
                ConversationTurnRecord(
                    conversation_id=conversation_id,
                    position=(position or 0) + 1,
                    role=role,
                    content=content,
                )
            )
            conversation = session.get(ConversationRecord, conversation_id)
            if conversation is not None:
                conversation.updated_at = datetime.now(timezone.utc)
            session.commit()

    def conversation_history(self, conversation_id: str, limit: int = 40) -> list[dict[str, str]]:
        with self._session_factory() as session:
            rows = session.scalars(
                select(ConversationTurnRecord)
                .where(ConversationTurnRecord.conversation_id == conversation_id)
                .order_by(desc(ConversationTurnRecord.position))
                .limit(limit)
            ).all()
            return [
                {"role": row.role, "content": row.content}
                for row in reversed(rows)
            ]

    def list_conversations(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._session_factory() as session:
            conversations = session.scalars(
                select(ConversationRecord).order_by(desc(ConversationRecord.updated_at)).limit(limit)
            ).all()
            return [
                {
                    "id": item.id,
                    "title": item.title,
                    "turn_count": session.scalar(
                        select(func.count(ConversationTurnRecord.id)).where(
                            ConversationTurnRecord.conversation_id == item.id
                        )
                    )
                    or 0,
                    "created_at": _iso(item.created_at),
                    "updated_at": _iso(item.updated_at),
                }
                for item in conversations
            ]

    def get_conversation(self, conversation_id: str) -> dict[str, Any] | None:
        with self._session_factory() as session:
            conversation = session.get(ConversationRecord, conversation_id)
            if conversation is None:
                return None
            turns = session.scalars(
                select(ConversationTurnRecord)
                .where(ConversationTurnRecord.conversation_id == conversation_id)
                .order_by(ConversationTurnRecord.position)
            ).all()
            return {
                "id": conversation.id,
                "title": conversation.title,
                "turn_count": len(turns),
                "created_at": _iso(conversation.created_at),
                "updated_at": _iso(conversation.updated_at),
                "messages": [
                    {
                        "id": turn.id,
                        "role": turn.role,
                        "content": turn.content,
                        "created_at": _iso(turn.created_at),
                    }
                    for turn in turns
                ],
            }

    def delete_conversation(self, conversation_id: str) -> bool:
        with self._session_factory() as session:
            conversation = session.get(ConversationRecord, conversation_id)
            if conversation is None:
                return False
            memories = session.scalars(
                select(LongTermMemoryRecord).where(
                    LongTermMemoryRecord.conversation_id == conversation_id
                )
            ).all()
            for memory in memories:
                self._delete_vector(session, memory.id)
                session.delete(memory)
            session.delete(conversation)
            session.commit()
            return True

    def save_memory(
        self,
        content: str,
        category: str,
        source: str,
        conversation_id: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        vector = embed_text(content)
        memory = LongTermMemoryRecord(
            content=content,
            category=category,
            source=source,
            conversation_id=conversation_id,
            metadata_json=metadata or {},
            embedding=vector,
        )
        with self._session_factory() as session:
            session.add(memory)
            session.flush()
            if session.get_bind().dialect.name == "sqlite":
                session.connection().exec_driver_sql(
                    "INSERT INTO long_term_vectors(memory_id, tenant_id, embedding) "
                    "VALUES (?, ?, ?)",
                    (memory.id, memory.tenant_id, _vector_bytes(vector)),
                )
            session.commit()
            session.refresh(memory)
            return self._memory_dict(memory)

    def search_memories(self, query: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
        with self._session_factory() as session:
            dialect = session.get_bind().dialect.name
            if query and dialect == "sqlite":
                matches = session.connection().exec_driver_sql(
                    "SELECT memory_id, distance FROM long_term_vectors "
                    "WHERE tenant_id = ? AND embedding MATCH ? AND k = ? ORDER BY distance",
                    (current_tenant_id(), _vector_bytes(embed_text(query)), limit),
                ).all()
                score_by_id = {row[0]: max(0.0, 1.0 - float(row[1])) for row in matches}
                score_by_id = {
                    memory_id: score
                    for memory_id, score in score_by_id.items()
                    if score >= 0.15
                }
                ids = list(score_by_id)
                if not ids:
                    return []
                records = session.scalars(
                    select(LongTermMemoryRecord).where(LongTermMemoryRecord.id.in_(ids))
                ).all()
                return [
                    {**self._memory_dict(record), "relevance": score_by_id[record.id]}
                    for record in sorted(records, key=lambda record: score_by_id[record.id], reverse=True)
                ]
            if query and dialect == "postgresql":
                distance = LongTermMemoryRecord.embedding.cosine_distance(
                    embed_text(query)
                ).label("distance")
                matches = session.execute(
                    select(LongTermMemoryRecord, distance)
                    .order_by(distance)
                    .limit(limit)
                ).all()
                return [
                    {
                        **self._memory_dict(record),
                        "relevance": max(0.0, 1.0 - float(distance_value)),
                    }
                    for record, distance_value in matches
                    if float(distance_value) <= 0.85
                ]

            records = session.scalars(
                select(LongTermMemoryRecord).order_by(desc(LongTermMemoryRecord.created_at)).limit(limit)
            ).all()
            return [
                {**self._memory_dict(record), "relevance": None}
                for record in records
            ]

    def delete_memory(self, memory_id: str) -> bool:
        with self._session_factory() as session:
            memory = session.get(LongTermMemoryRecord, memory_id)
            if memory is None:
                return False
            self._delete_vector(session, memory.id)
            session.delete(memory)
            session.commit()
            return True

    @staticmethod
    def _delete_vector(session: Session, memory_id: str) -> None:
        if session.get_bind().dialect.name == "sqlite":
            session.connection().exec_driver_sql(
                "DELETE FROM long_term_vectors WHERE memory_id = ? AND tenant_id = ?",
                (memory_id, current_tenant_id()),
            )

    @staticmethod
    def _memory_dict(memory: LongTermMemoryRecord) -> dict[str, Any]:
        return {
            "id": memory.id,
            "content": memory.content,
            "category": memory.category,
            "source": memory.source,
            "conversation_id": memory.conversation_id,
            "metadata": memory.metadata_json,
            "created_at": _iso(memory.created_at),
        }

    def create_workflow(
        self, conversation_id: str, objective: str, execution_id: str
    ) -> None:
        with self._session_factory() as session:
            session.add(
                WorkflowExecutionRecord(
                    id=execution_id,
                    conversation_id=conversation_id,
                    objective=objective,
                    status="running",
                )
            )
            session.commit()

    def finish_workflow(
        self,
        execution_id: str,
        status: str,
        result: dict[str, Any] | None = None,
        error: str | None = None,
    ) -> None:
        with self._session_factory() as session:
            workflow = session.get(WorkflowExecutionRecord, execution_id)
            if workflow is None:
                raise LookupError(f"Workflow execution {execution_id} was not found.")
            workflow.status = status
            workflow.result_data = result
            workflow.error = error
            workflow.completed_at = datetime.now(timezone.utc)
            session.commit()

    def start_agent_activity(
        self, workflow_id: str, agent_id: str, input_data: dict[str, Any]
    ) -> str:
        activity_id = str(uuid4())
        with self._session_factory() as session:
            session.add(
                AgentActivityRecord(
                    id=activity_id,
                    workflow_id=workflow_id,
                    agent_id=agent_id,
                    status="running",
                    input_data=input_data,
                )
            )
            session.commit()
        return activity_id

    def finish_agent_activity(
        self,
        activity_id: str,
        status: str,
        output_data: dict[str, Any] | None = None,
        error: str | None = None,
    ) -> None:
        with self._session_factory() as session:
            activity = session.get(AgentActivityRecord, activity_id)
            if activity is None:
                raise LookupError(f"Agent activity {activity_id} was not found.")
            activity.status = status
            activity.output_data = output_data
            activity.error = error
            activity.completed_at = datetime.now(timezone.utc)
            session.commit()

    def list_agent_activity(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._session_factory() as session:
            activities = session.scalars(
                select(AgentActivityRecord)
                .order_by(desc(AgentActivityRecord.started_at))
                .limit(limit)
            ).all()
            return [self._activity_dict(item) for item in activities]

    def agent_statistics(self) -> dict[str, dict[str, Any]]:
        with self._session_factory() as session:
            rows = session.execute(
                select(
                    AgentActivityRecord.agent_id,
                    func.count(AgentActivityRecord.id),
                    func.max(
                        func.coalesce(
                            AgentActivityRecord.completed_at,
                            AgentActivityRecord.started_at,
                        )
                    ),
                ).group_by(AgentActivityRecord.agent_id)
            ).all()
            return {
                agent_id: {
                    "execution_count": count,
                    "last_activity": _iso(last_activity),
                }
                for agent_id, count, last_activity in rows
            }

    def list_workflows(self, limit: int = 20) -> list[dict[str, Any]]:
        with self._session_factory() as session:
            workflows = session.scalars(
                select(WorkflowExecutionRecord)
                .order_by(desc(WorkflowExecutionRecord.started_at))
                .limit(limit)
            ).all()
            return [self._workflow_dict(session, item) for item in workflows]

    def get_workflow(self, execution_id: str) -> dict[str, Any] | None:
        with self._session_factory() as session:
            workflow = session.get(WorkflowExecutionRecord, execution_id)
            return self._workflow_dict(session, workflow) if workflow else None

    @classmethod
    def _workflow_dict(
        cls, session: Session, workflow: WorkflowExecutionRecord
    ) -> dict[str, Any]:
        activities = session.scalars(
            select(AgentActivityRecord)
            .where(AgentActivityRecord.workflow_id == workflow.id)
            .order_by(AgentActivityRecord.started_at)
        ).all()
        return {
            "id": workflow.id,
            "conversation_id": workflow.conversation_id,
            "objective": workflow.objective,
            "status": workflow.status,
            "result": workflow.result_data,
            "error": workflow.error,
            "started_at": _iso(workflow.started_at),
            "completed_at": _iso(workflow.completed_at),
            "activities": [cls._activity_dict(item) for item in activities],
        }

    @staticmethod
    def _activity_dict(activity: AgentActivityRecord) -> dict[str, Any]:
        return {
            "id": activity.id,
            "workflow_id": activity.workflow_id,
            "agent_id": activity.agent_id,
            "status": activity.status,
            "input": activity.input_data,
            "output": activity.output_data,
            "error": activity.error,
            "started_at": _iso(activity.started_at),
            "completed_at": _iso(activity.completed_at),
        }
