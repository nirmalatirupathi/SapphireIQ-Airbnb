from pathlib import Path
import json
import struct

from alembic import command
from alembic.config import Config
import sqlite_vec
from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import StaticPool
from sqlalchemy import Engine
from sqlalchemy import String
from sqlalchemy.orm import Mapped, Session, mapped_column, with_loader_criteria

from app.core.config import Settings
from app.memory.embeddings import DIMENSIONS
from app.security.tenancy import TenantScoped, current_tenant_id


class Base(DeclarativeBase):
    pass


class TenantMixin(TenantScoped):
    tenant_id: Mapped[str] = mapped_column(String(128), nullable=False, index=True)


@event.listens_for(Session, "do_orm_execute")
def scope_orm_queries_to_tenant(execute_state) -> None:
    if execute_state.is_select and not execute_state.execution_options.get(
        "include_all_tenants", False
    ):
        tenant_id = current_tenant_id()
        execute_state.statement = execute_state.statement.options(
            with_loader_criteria(
                TenantMixin,
                lambda model: model.tenant_id == tenant_id,
                include_aliases=True,
            )
        )


@event.listens_for(Session, "before_flush")
def assign_and_validate_tenant(session, _flush_context, _instances) -> None:
    tenant_id = current_tenant_id()
    for instance in session.new.union(session.dirty):
        if isinstance(instance, TenantMixin):
            if instance.tenant_id is None:
                instance.tenant_id = tenant_id
            elif instance.tenant_id != tenant_id:
                raise PermissionError("A record cannot be written across tenant boundaries.")


def create_database(settings: Settings) -> tuple[Engine, sessionmaker[Session]]:
    url = make_url(settings.database_url)
    connect_args = {}
    engine_options = {}
    if url.get_backend_name() == "sqlite":
        connect_args["check_same_thread"] = False
        if url.database and url.database != ":memory:":
            Path(url.database).parent.mkdir(parents=True, exist_ok=True)
        if url.database in (None, "", ":memory:"):
            engine_options["poolclass"] = StaticPool
    engine = create_engine(
        url,
        connect_args=connect_args,
        **engine_options,
    )
    if url.get_backend_name() == "sqlite":
        @event.listens_for(engine, "connect")
        def load_vector_extension(connection, _record) -> None:
            cursor = connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
            connection.enable_load_extension(True)
            try:
                sqlite_vec.load(connection)
            finally:
                connection.enable_load_extension(False)

    return engine, sessionmaker(bind=engine, expire_on_commit=False)


def initialize_database(engine: Engine) -> None:
    from app.tools.models import BusinessTask, ToolExecutionRecord
    from app.workflows.models import (
        AutomationRunRecord,
        DecisionRecord,
        WorkflowApprovalRecord,
        WorkflowStepRecord,
    )
    from app.memory.models import (
        AgentActivityRecord,
        ConversationRecord,
        ConversationTurnRecord,
        LongTermMemoryRecord,
        WorkflowExecutionRecord,
    )

    del BusinessTask, ToolExecutionRecord, ConversationRecord, ConversationTurnRecord
    del AgentActivityRecord, WorkflowExecutionRecord
    del AutomationRunRecord, WorkflowStepRecord, WorkflowApprovalRecord, DecisionRecord
    if engine.dialect.name == "postgresql":
        from sqlalchemy import text

        with engine.begin() as connection:
            connection.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    if engine.url.database not in (None, "", ":memory:"):
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        config.set_main_option("script_location", str(Path(config.config_file_name).parent / "migrations"))
        config.set_section_option(
            config.config_ini_section,
            "sqlalchemy.url",
            engine.url.render_as_string(hide_password=False).replace("%", "%%"),
        )
        with engine.begin() as connection:
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
    Base.metadata.create_all(bind=engine)
    if engine.dialect.name == "sqlite":
        with engine.begin() as connection:
            table = connection.exec_driver_sql(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='long_term_vectors'"
            ).first()
            columns = (
                {
                    row[1]
                    for row in connection.exec_driver_sql(
                        "PRAGMA table_info(long_term_vectors)"
                    ).all()
                }
                if table
                else set()
            )
            if not table or "tenant_id" not in columns:
                vectors = (
                    connection.exec_driver_sql(
                        "SELECT id, tenant_id, embedding FROM long_term_memories"
                    ).all()
                    if table
                    else []
                )
                if table:
                    connection.exec_driver_sql("DROP TABLE long_term_vectors")
                connection.exec_driver_sql(
                    "CREATE VIRTUAL TABLE long_term_vectors USING "
                    f"vec0(memory_id TEXT PRIMARY KEY, tenant_id TEXT PARTITION KEY, "
                    f"embedding FLOAT[{DIMENSIONS}] distance_metric=cosine)"
                )
                for memory_id, tenant_id, embedding in vectors:
                    vector = json.loads(embedding) if isinstance(embedding, str) else embedding
                    connection.exec_driver_sql(
                        "INSERT INTO long_term_vectors(memory_id, tenant_id, embedding) "
                        "VALUES (?, ?, ?)",
                        (memory_id, tenant_id or "local", struct.pack(f"<{DIMENSIONS}f", *vector)),
                    )
    elif engine.dialect.name == "postgresql":
        from sqlalchemy import text

        with engine.begin() as connection:
            connection.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            connection.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_long_term_memories_embedding "
                    "ON long_term_memories USING hnsw (embedding vector_cosine_ops)"
                )
            )
