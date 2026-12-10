import json
import struct
from pathlib import Path

import sqlite_vec
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable

from app.core.config import Settings
from app.db import create_database, initialize_database
from app.memory.embeddings import DIMENSIONS, embed_text
from app.memory.models import ConversationRecord, LongTermMemoryRecord
from app.memory.store import MemoryStore


def _settings(database_path: Path) -> Settings:
    return Settings(database_url=f"sqlite:///{database_path.as_posix()}")


def test_fresh_persistent_sqlite_runs_all_migrations(tmp_path: Path) -> None:
    database_path = tmp_path / "fresh.db"
    engine, _ = create_database(_settings(database_path))
    initialize_database(engine)

    with engine.connect() as connection:
        assert connection.scalar(text("SELECT version_num FROM alembic_version")) == "0002_task_idempotency"
        assert "tenant_id" in {
            column["name"] for column in inspect(connection).get_columns("automation_runs")
        }
        assert "approved_at" in {
            column["name"] for column in inspect(connection).get_columns("tool_executions")
        }
    engine.dispose()


def test_postgresql_memory_model_compiles_to_pgvector_with_tenant_scope() -> None:
    ddl = str(
        CreateTable(LongTermMemoryRecord.__table__).compile(
            dialect=postgresql.dialect()
        )
    )
    assert "embedding VECTOR(384) NOT NULL" in ddl
    assert "tenant_id VARCHAR(128) NOT NULL" in ddl


def test_populated_milestone_three_sqlite_migrates_and_preserves_vector_memory(
    tmp_path: Path,
) -> None:
    database_path = tmp_path / "legacy-populated.db"
    legacy_engine = create_engine(f"sqlite:///{database_path.as_posix()}")
    vector = embed_text("Existing Milestone 3 memory should survive schema migration.")
    vector_json = json.dumps(vector)
    with legacy_engine.begin() as connection:
        connection.exec_driver_sql(
            "CREATE TABLE conversations (id VARCHAR(36) PRIMARY KEY, title VARCHAR(200) NOT NULL, "
            "created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL)"
        )
        connection.exec_driver_sql(
            "INSERT INTO conversations VALUES "
            "('conversation-1', 'Existing thread', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
        )
        connection.exec_driver_sql(
            "CREATE TABLE conversation_turns (id VARCHAR(36) PRIMARY KEY, "
            "conversation_id VARCHAR(36) NOT NULL, position INTEGER NOT NULL, role VARCHAR(16) NOT NULL, "
            "content TEXT NOT NULL, created_at DATETIME NOT NULL, "
            "UNIQUE(conversation_id, position))"
        )
        connection.exec_driver_sql(
            "INSERT INTO conversation_turns VALUES "
            "('turn-1', 'conversation-1', 1, 'user', 'Old conversation turn', CURRENT_TIMESTAMP)"
        )
        connection.exec_driver_sql(
            "CREATE TABLE agent_workflows (id VARCHAR(36) PRIMARY KEY, conversation_id VARCHAR(36) NOT NULL, "
            "objective TEXT NOT NULL, status VARCHAR(20) NOT NULL, result_data JSON, error TEXT, "
            "started_at DATETIME NOT NULL, completed_at DATETIME)"
        )
        connection.exec_driver_sql(
            "CREATE TABLE agent_activity (id VARCHAR(36) PRIMARY KEY, workflow_id VARCHAR(36) NOT NULL, "
            "agent_id VARCHAR(32) NOT NULL, status VARCHAR(20) NOT NULL, input_data JSON NOT NULL, "
            "output_data JSON, error TEXT, started_at DATETIME NOT NULL, completed_at DATETIME)"
        )
        connection.exec_driver_sql(
            "CREATE TABLE long_term_memories (id VARCHAR(36) PRIMARY KEY, content TEXT NOT NULL, "
            "category VARCHAR(32) NOT NULL, source VARCHAR(32) NOT NULL, conversation_id VARCHAR(36), "
            "metadata_json JSON NOT NULL, embedding JSON NOT NULL, created_at DATETIME NOT NULL)"
        )
        connection.exec_driver_sql(
            "INSERT INTO long_term_memories VALUES "
            "('memory-1', 'Existing Milestone 3 memory should survive schema migration.', "
            "'knowledge', 'user', NULL, '{}', ?, CURRENT_TIMESTAMP)",
            (vector_json,),
        )
        connection.exec_driver_sql(
            "CREATE TABLE business_tasks (id VARCHAR(36) PRIMARY KEY, title VARCHAR(200) NOT NULL, "
            "description TEXT NOT NULL, status VARCHAR(20) NOT NULL, created_at DATETIME NOT NULL, "
            "updated_at DATETIME NOT NULL)"
        )
        connection.exec_driver_sql(
            "CREATE TABLE tool_executions (id VARCHAR(36) PRIMARY KEY, tool_name VARCHAR(64) NOT NULL, "
            "status VARCHAR(20) NOT NULL, input_data JSON NOT NULL, output_data JSON, error TEXT, "
            "duration_ms INTEGER NOT NULL, attempts INTEGER NOT NULL, created_at DATETIME NOT NULL)"
        )
    with legacy_engine.connect() as connection:
        connection.connection.driver_connection.enable_load_extension(True)
        try:
            sqlite_vec.load(connection.connection.driver_connection)
        finally:
            connection.connection.driver_connection.enable_load_extension(False)
        connection.exec_driver_sql(
            f"CREATE VIRTUAL TABLE long_term_vectors USING "
            f"vec0(memory_id TEXT PRIMARY KEY, embedding FLOAT[{DIMENSIONS}] distance_metric=cosine)"
        )
        connection.exec_driver_sql(
            "INSERT INTO long_term_vectors(memory_id, embedding) VALUES (?, ?)",
            ("memory-1", struct.pack(f"<{DIMENSIONS}f", *vector)),
        )
        connection.commit()
    legacy_engine.dispose()

    engine, session_factory = create_database(_settings(database_path))
    initialize_database(engine)
    with session_factory() as session:
        conversation = session.scalar(
            select(ConversationRecord).where(ConversationRecord.id == "conversation-1")
        )
        memory = session.scalar(
            select(LongTermMemoryRecord).where(LongTermMemoryRecord.id == "memory-1")
        )
        assert conversation is not None
        assert conversation.tenant_id == "local"
        assert memory is not None
        assert memory.tenant_id == "local"

    retrieved = MemoryStore(session_factory).search_memories(
        "Existing Milestone 3 memory should survive schema migration.", limit=5
    )
    assert [item["id"] for item in retrieved] == ["memory-1"]
    with engine.connect() as connection:
        vector_columns = {
            row[1]
            for row in connection.exec_driver_sql("PRAGMA table_info(long_term_vectors)").all()
        }
        assert "tenant_id" in vector_columns
        assert connection.scalar(text("SELECT version_num FROM alembic_version")) == "0002_task_idempotency"
    engine.dispose()
