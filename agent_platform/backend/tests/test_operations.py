from contextlib import nullcontext
from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import struct
import sys
import threading
import time
from types import SimpleNamespace

from app.core.config import Settings
from app.db import create_database, initialize_database
from app.memory.embeddings import embed_text
from app.memory.models import (
    AgentActivityRecord,
    ConversationRecord,
    ConversationTurnRecord,
    LongTermMemoryRecord,
    WorkflowExecutionRecord,
)
from app.operations import backup as backup_operations
from app.operations import cli as operations_cli
from app.operations.backup import (
    BackupError,
    BackupService,
    restore_postgresql_backup,
    restore_sqlite_backup,
)
from app.operations.retention import RetentionService
from app.security.tenancy import reset_current_tenant, set_current_tenant
from app.tools.models import ToolExecutionRecord
from app.workflows.models import (
    AutomationRunRecord,
    DecisionRecord,
    WorkflowApprovalRecord,
    WorkflowStepRecord,
)


def _settings(database_path: Path, backup_directory: Path) -> Settings:
    return Settings(
        database_url=f"sqlite:///{database_path.as_posix()}",
        backup_directory=str(backup_directory),
    )


def test_retention_dry_run_and_enforcement_respect_cutoffs_and_tenant_scope(
    tmp_path: Path,
) -> None:
    database_path = tmp_path / "retention.db"
    settings = _settings(database_path, tmp_path / "backups")
    engine, session_factory = create_database(settings)
    initialize_database(engine)
    now = datetime.now(timezone.utc)
    old = now - timedelta(days=91)
    recent = now - timedelta(days=89)
    boundary = now - timedelta(days=90)
    tenant_token = set_current_tenant("tenant-a")
    try:
        with session_factory() as session:
            session.add_all(
                [
                    AutomationRunRecord(
                        id="old-run",
                        workflow_type="business_research",
                        definition_version=1,
                        definition_snapshot={},
                        objective="Old workflow execution",
                        status="completed",
                        request_hash="old",
                        state_data={},
                        created_by="tester",
                        created_at=old,
                    ),
                    AutomationRunRecord(
                        id="recent-run",
                        workflow_type="business_research",
                        definition_version=1,
                        definition_snapshot={},
                        objective="Recent workflow execution",
                        status="completed",
                        request_hash="recent",
                        state_data={},
                        created_by="tester",
                        created_at=recent,
                    ),
                    AutomationRunRecord(
                        id="boundary-run",
                        workflow_type="business_research",
                        definition_version=1,
                        definition_snapshot={},
                        objective="Execution on the retention boundary",
                        status="completed",
                        request_hash="boundary",
                        state_data={},
                        created_by="tester",
                        created_at=boundary,
                    ),
                    ToolExecutionRecord(
                        id="old-tool",
                        tool_name="calculator",
                        status="success",
                        input_data={},
                        duration_ms=1,
                        attempts=1,
                        created_at=old,
                    ),
                    ToolExecutionRecord(
                        id="recent-tool",
                        tool_name="calculator",
                        status="success",
                        input_data={},
                        duration_ms=1,
                        attempts=1,
                        created_at=recent,
                    ),
                    ConversationRecord(
                        id="old-conversation",
                        title="Old conversation",
                        created_at=old,
                        updated_at=old,
                    ),
                    ConversationRecord(
                        id="recent-conversation",
                        title="Recent conversation",
                        created_at=recent,
                        updated_at=recent,
                    ),
                    WorkflowExecutionRecord(
                        id="old-agent-workflow",
                        conversation_id="recent-conversation",
                        objective="Old agent workflow",
                        status="completed",
                        started_at=old,
                    ),
                    WorkflowExecutionRecord(
                        id="recent-agent-workflow",
                        conversation_id="recent-conversation",
                        objective="Recent agent workflow",
                        status="completed",
                        started_at=recent,
                    ),
                ]
            )
            session.flush()
            session.add_all(
                [
                    WorkflowStepRecord(
                        id="old-run-step",
                        run_id="old-run",
                        step_key="planning",
                        status="completed",
                        input_data={},
                    ),
                    WorkflowApprovalRecord(
                        id="old-run-approval",
                        run_id="old-run",
                        decision="reject",
                        actor_id="tester",
                    ),
                    DecisionRecord(
                        id="old-run-decision",
                        workflow_run_id="old-run",
                        recommendation={},
                        status="rejected",
                    ),
                ]
            )
            session.add_all(
                [
                    AgentActivityRecord(
                        id="old-agent-activity",
                        workflow_id="old-agent-workflow",
                        agent_id="planning",
                        status="completed",
                        input_data={},
                        started_at=old,
                    ),
                    AgentActivityRecord(
                        id="recent-agent-activity",
                        workflow_id="recent-agent-workflow",
                        agent_id="planning",
                        status="completed",
                        input_data={},
                        started_at=recent,
                    ),
                    ConversationTurnRecord(
                        id="old-turn",
                        conversation_id="old-conversation",
                        position=1,
                        role="user",
                        content="Old",
                        created_at=old,
                    ),
                    ConversationTurnRecord(
                        id="recent-turn",
                        conversation_id="recent-conversation",
                        position=1,
                        role="user",
                        content="Recent",
                        created_at=recent,
                    ),
                    LongTermMemoryRecord(
                        id="old-memory",
                        content="Old knowledge memory",
                        category="knowledge",
                        source="user",
                        metadata_json={},
                        embedding=embed_text("Old knowledge memory"),
                        created_at=old,
                    ),
                    LongTermMemoryRecord(
                        id="recent-memory",
                        content="Recent knowledge memory",
                        category="knowledge",
                        source="user",
                        metadata_json={},
                        embedding=embed_text("Recent knowledge memory"),
                        created_at=recent,
                    ),
                ]
            )
            session.commit()
        with engine.begin() as connection:
            connection.exec_driver_sql(
                "INSERT INTO long_term_vectors(memory_id, tenant_id, embedding) "
                "VALUES (?, ?, ?)",
                (
                    "old-memory",
                    "tenant-a",
                    struct.pack(
                        f"<{len(embed_text('Old knowledge memory'))}f",
                        *embed_text("Old knowledge memory"),
                    ),
                ),
            )
            connection.exec_driver_sql(
                "INSERT INTO long_term_vectors(memory_id, tenant_id, embedding) "
                "VALUES (?, ?, ?)",
                (
                    "recent-memory",
                    "tenant-a",
                    struct.pack(
                        f"<{len(embed_text('Recent knowledge memory'))}f",
                        *embed_text("Recent knowledge memory"),
                    ),
                ),
            )
    finally:
        reset_current_tenant(tenant_token)

    service = RetentionService(settings, session_factory)
    dry_run = service.run_once(now=now, dry_run=True)
    assert dry_run["dry_run"] is True
    assert dry_run["records"]["automation_runs"] == 1
    assert dry_run["records"]["agent_workflows"] == 1
    assert dry_run["records"]["agent_activities"] == 1
    assert dry_run["records"]["tool_executions"] == 1
    assert dry_run["records"]["conversations"] == 1
    assert dry_run["records"]["conversation_turns"] == 1
    assert dry_run["records"]["long_term_memories"] == 1
    verify_token = set_current_tenant("tenant-a")
    try:
        with session_factory() as session:
            assert session.get(AutomationRunRecord, "old-run") is not None
            assert session.get(ToolExecutionRecord, "old-tool") is not None
    finally:
        reset_current_tenant(verify_token)

    result = service.run_once(now=now, dry_run=False)
    assert result["total"] >= 5
    verify_token = set_current_tenant("tenant-a")
    try:
        with session_factory() as session:
            assert session.get(AutomationRunRecord, "old-run") is None
            assert session.get(WorkflowStepRecord, "old-run-step") is None
            assert session.get(WorkflowApprovalRecord, "old-run-approval") is None
            assert session.get(DecisionRecord, "old-run-decision") is None
            assert session.get(AutomationRunRecord, "recent-run") is not None
            assert session.get(AutomationRunRecord, "boundary-run") is not None
            assert session.get(WorkflowExecutionRecord, "old-agent-workflow") is None
            assert session.get(WorkflowExecutionRecord, "recent-agent-workflow") is not None
            assert session.get(AgentActivityRecord, "old-agent-activity") is None
            assert session.get(AgentActivityRecord, "recent-agent-activity") is not None
            assert session.get(ToolExecutionRecord, "old-tool") is None
            assert session.get(ToolExecutionRecord, "recent-tool") is not None
            assert session.get(ConversationRecord, "old-conversation") is None
            assert session.get(ConversationRecord, "recent-conversation") is not None
            assert session.get(LongTermMemoryRecord, "old-memory") is None
            assert session.get(LongTermMemoryRecord, "recent-memory") is not None
    finally:
        reset_current_tenant(verify_token)
    with engine.connect() as connection:
        assert connection.exec_driver_sql(
            "SELECT count(*) FROM long_term_vectors WHERE memory_id = 'old-memory'"
        ).scalar_one() == 0
        assert connection.exec_driver_sql(
            "SELECT count(*) FROM long_term_vectors WHERE memory_id = 'recent-memory'"
        ).scalar_one() == 1
    engine.dispose()


def test_retention_applies_cutoffs_across_tenants_without_removing_recent_data(
    tmp_path: Path,
) -> None:
    settings = _settings(tmp_path / "tenant-retention.db", tmp_path / "backups")
    engine, session_factory = create_database(settings)
    initialize_database(engine)
    tenant_token = set_current_tenant("tenant-b")
    try:
        with session_factory() as session:
            session.add_all(
                [
                    ToolExecutionRecord(
                        id="tenant-b-old-tool",
                        tool_name="calculator",
                        status="success",
                        input_data={},
                        duration_ms=1,
                        attempts=1,
                        created_at=datetime.now(timezone.utc) - timedelta(days=91),
                    ),
                    ToolExecutionRecord(
                        id="tenant-b-recent-tool",
                        tool_name="calculator",
                        status="success",
                        input_data={},
                        duration_ms=1,
                        attempts=1,
                        created_at=datetime.now(timezone.utc) - timedelta(days=1),
                    ),
                ]
            )
            session.commit()
    finally:
        reset_current_tenant(tenant_token)
    token = set_current_tenant("tenant-a")
    try:
        RetentionService(settings, session_factory).run_once()
    finally:
        reset_current_tenant(token)
    token = set_current_tenant("tenant-b")
    try:
        with session_factory() as session:
            assert session.get(ToolExecutionRecord, "tenant-b-old-tool") is None
            assert session.get(ToolExecutionRecord, "tenant-b-recent-tool") is not None
    finally:
        reset_current_tenant(token)
    engine.dispose()


def test_sqlite_backup_integrity_restore_and_rotation(tmp_path: Path) -> None:
    database_path = tmp_path / "source.db"
    backup_directory = tmp_path / "backups"
    settings = _settings(database_path, backup_directory)
    engine, session_factory = create_database(settings)
    initialize_database(engine)
    with session_factory() as session:
        session.add(
            AutomationRunRecord(
                id="backup-run",
                workflow_type="business_research",
                definition_version=1,
                definition_snapshot={},
                objective="Persist across backup restore",
                status="completed",
                request_hash="backup",
                state_data={},
                created_by="tester",
            )
        )
        session.commit()

    backup_service = BackupService(settings, engine)
    backup = backup_service.create_backup()
    assert backup.exists()
    assert backup.suffix == ".sqlite3"
    assert backup_service.last_backup is not None
    assert backup_service.last_backup["status"] == "verified"
    restarted_backup_service = BackupService(settings, engine)
    assert restarted_backup_service.last_backup is not None
    assert restarted_backup_service.last_backup["path"] == str(backup.resolve())
    assert restarted_backup_service.last_backup["status"] == "present"

    restored_path = tmp_path / "restored.db"
    restore_sqlite_backup(backup, restored_path)
    restored_engine, restored_sessions = create_database(
        _settings(restored_path, backup_directory)
    )
    with restored_sessions() as session:
        assert session.get(AutomationRunRecord, "backup-run") is not None

    try:
        restore_sqlite_backup(backup, restored_path)
    except Exception as exc:
        assert "already exists" in str(exc)
    else:
        raise AssertionError("Restore must not overwrite an existing database.")

    old_backup = backup_directory / "agent-platform-expired.sqlite3"
    old_backup.write_bytes(b"expired")
    old_timestamp = datetime.now().timestamp() - timedelta(days=31).total_seconds()
    os.utime(old_backup, (old_timestamp, old_timestamp))
    unrelated = backup_directory / "do-not-delete.txt"
    unrelated.write_text("unrelated", encoding="utf-8")
    deleted = backup_service.prune()
    assert old_backup in deleted
    assert backup.exists()
    assert unrelated.exists()
    restored_engine.dispose()
    engine.dispose()


def test_operations_status_reports_scheduled_retention_run() -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    with TestClient(create_app(Settings(database_url="sqlite:///:memory:"))) as client:
        response = client.get("/api/operations/status")
        runtime_response = client.get("/api/settings")
    assert response.status_code == 200
    assert runtime_response.status_code == 200
    result = response.json()
    runtime = runtime_response.json()
    assert result["retention_mode"] == "enforcing"
    assert result["retention_last_error"] is None
    assert result["backup_last_error"] is None
    assert result["retention_last_run"]["dry_run"] is False
    assert result["retention_last_run"]["records"]["automation_runs"] == 0
    assert set(result) == {
        "retention_last_run",
        "retention_last_error",
        "last_backup",
        "backup_last_error",
        "retention_mode",
        "backup_interval_hours",
        "backup_retention_days",
    }
    assert set(result["retention_last_run"]) == {
        "completed_at",
        "dry_run",
        "cutoffs",
        "records",
        "total",
    }
    assert set(runtime) == {
        "environment",
        "auth_mode",
        "oidc_roles_claim",
        "oidc_approver_role",
        "llm_provider",
        "openai_key_configured",
        "database_backend",
        "workflow_timeout_seconds",
        "workflow_max_concurrency_per_process",
        "cors_origins",
        "search_configured",
        "weather_configured",
        "execution_retention_days",
        "conversation_retention_days",
        "memory_retention_days",
        "retention_interval_hours",
        "retention_dry_run",
        "backup_interval_hours",
        "backup_timeout_seconds",
        "backup_retention_days",
        "backup_directory",
    }


def test_periodic_backup_shutdown_waits_for_active_operation_without_duplicate_workers(
    monkeypatch,
) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    entered_operation = threading.Event()
    release_operation = threading.Event()
    shutdown_requested = threading.Event()
    invocation_count = 0
    settings = Settings(database_url="sqlite:///:memory:")
    settings.backup_interval_hours = 0
    app = create_app(settings)

    def blocking_backup() -> None:
        nonlocal invocation_count
        invocation_count += 1
        entered_operation.set()
        if not release_operation.wait(timeout=10):
            raise TimeoutError("Test did not release the scheduled backup.")

    monkeypatch.setattr(app.state.backup_service, "create_backup", blocking_backup)

    def serve_then_shutdown() -> None:
        with TestClient(app):
            shutdown_requested.wait(timeout=10)

    with ThreadPoolExecutor(max_workers=1) as pool:
        lifecycle = pool.submit(serve_then_shutdown)
        assert entered_operation.wait(timeout=10)
        shutdown_requested.set()
        time.sleep(0.1)
        assert not lifecycle.done()
        release_operation.set()
        lifecycle.result(timeout=10)

    assert invocation_count == 1


def test_postgresql_restore_validates_archive_and_restores_to_empty_target(
    tmp_path: Path, monkeypatch
) -> None:
    archive = tmp_path / "agent-platform-test.dump"
    archive.write_bytes(b"test archive")
    commands: list[tuple[list[str], dict[str, str]]] = []

    class EmptyTargetEngine:
        dialect = SimpleNamespace(name="postgresql")

        def __init__(self) -> None:
            self.disposed = False

        def begin(self):
            return nullcontext(self)

        def execute(self, statement) -> None:
            assert "CREATE EXTENSION IF NOT EXISTS vector" in str(statement)

        def scalar(self, statement) -> bool:
            assert "pg_catalog.pg_class" in str(statement)
            assert "n.nspname NOT LIKE 'pg_%'" in str(statement)
            return False

        def dispose(self) -> None:
            self.disposed = True

    target_engine = EmptyTargetEngine()
    monkeypatch.setattr(backup_operations.shutil, "which", lambda _name: "pg_restore")

    def make_target_engine(url):
        assert url.query["connect_timeout"] == "30"
        return target_engine

    monkeypatch.setattr(
        backup_operations,
        "create_engine",
        make_target_engine,
    )

    def run(command, **kwargs):
        commands.append((command, kwargs["env"]))
        return SimpleNamespace(returncode=0, stdout="archive contents", stderr="")

    monkeypatch.setattr(backup_operations.subprocess, "run", run)
    restore_postgresql_backup(
        archive,
        "postgresql+psycopg://agent:secret@postgres.example:5432/restore_db?sslmode=require",
        timeout_seconds=45,
    )

    assert len(commands) == 2
    assert commands[0][0][1:] == ["--list", str(archive.resolve())]
    assert commands[1][0][1:] == [
        "--no-owner",
        "--exit-on-error",
        "--dbname",
        "restore_db",
        str(archive.resolve()),
    ]
    assert all("secret" not in " ".join(command) for command, _ in commands)
    assert all(environment["PGPASSWORD"] == "secret" for _, environment in commands)
    assert all(environment["PGHOST"] == "postgres.example" for _, environment in commands)
    assert all(environment["PGSSLMODE"] == "require" for _, environment in commands)
    assert target_engine.disposed


def test_postgresql_restore_refuses_nonempty_target(tmp_path: Path, monkeypatch) -> None:
    archive = tmp_path / "agent-platform-test.dump"
    archive.write_bytes(b"test archive")
    calls: list[list[str]] = []

    class NonemptyTargetEngine:
        def begin(self):
            return nullcontext(self)

        def execute(self, _statement) -> None:
            return None

        def scalar(self, _statement) -> bool:
            return True

        def dispose(self) -> None:
            return None

    monkeypatch.setattr(backup_operations.shutil, "which", lambda _name: "pg_restore")
    monkeypatch.setattr(
        backup_operations,
        "create_engine",
        lambda _url: NonemptyTargetEngine(),
    )
    monkeypatch.setattr(
        backup_operations.subprocess,
        "run",
        lambda command, **_kwargs: (
            calls.append(command) or SimpleNamespace(returncode=0, stdout="", stderr="")
        ),
    )

    try:
        restore_postgresql_backup(
            archive, "postgresql+psycopg://agent@localhost:5432/occupied"
        )
    except BackupError as exc:
        assert "must not contain user tables or views" in str(exc)
    else:
        raise AssertionError("Restore must refuse a non-empty PostgreSQL target.")

    assert len(calls) == 1
    assert calls[0][1] == "--list"


def test_postgresql_backup_runs_dump_and_validates_archive(
    tmp_path: Path, monkeypatch
) -> None:
    calls: list[list[str]] = []
    settings = Settings(
        backup_directory=str(tmp_path / "postgres-backups"),
        backup_timeout_seconds=45,
    )
    engine = type(
        "PostgresEngine",
        (),
        {
            "dialect": type("Dialect", (), {"name": "postgresql"})(),
            "url": "postgresql+psycopg://agent:secret@postgres.example:5432/agent_db?sslmode=require",
        },
    )()
    monkeypatch.setattr(backup_operations.shutil, "which", lambda name: name)

    def run(command, **kwargs):
        calls.append(command)
        if command[0] == "pg_dump":
            Path(command[command.index("--file") + 1]).write_bytes(b"custom archive")
        else:
            assert command[1] == "--list"
        assert kwargs["env"]["PGPASSWORD"] == "secret"
        assert kwargs["env"]["PGSSLMODE"] == "require"
        return SimpleNamespace(returncode=0, stdout="archive list", stderr="")

    monkeypatch.setattr(backup_operations.subprocess, "run", run)
    backup = BackupService(settings, engine).create_backup()

    assert backup.exists()
    assert backup.suffix == ".dump"
    assert len(calls) == 2
    assert calls[0][1:4] == ["--format=custom", "--no-owner", "--file"]
    assert calls[1][1] == "--list"


def test_postgresql_restore_cli_uses_secret_settings_and_target_path(
    tmp_path: Path, monkeypatch, capsys
) -> None:
    archive = tmp_path / "agent-platform-test.dump"
    archive.write_bytes(b"test archive")
    settings = Settings(
        restore_database_url="postgresql+psycopg://agent:secret@localhost/restore",
        backup_timeout_seconds=42,
    )
    calls: list[tuple[Path, str, int]] = []
    monkeypatch.setattr(operations_cli, "get_settings", lambda: settings)
    monkeypatch.setattr(
        operations_cli,
        "restore_postgresql_backup",
        lambda path, url, timeout_seconds: calls.append(
            (path, url, timeout_seconds)
        ),
    )
    monkeypatch.setattr(
        sys,
        "argv",
        ["agent-operations", "restore-postgresql", str(archive)],
    )

    operations_cli.main()

    assert calls == [
        (
            archive,
            "postgresql+psycopg://agent:secret@localhost/restore",
            42,
        )
    ]
    assert "secret" not in capsys.readouterr().out


def test_postgresql_restore_cli_rejects_empty_target_configuration(
    tmp_path: Path, monkeypatch, capsys
) -> None:
    archive = tmp_path / "agent-platform-test.dump"
    archive.write_bytes(b"test archive")
    monkeypatch.setattr(
        operations_cli,
        "get_settings",
        lambda: Settings(restore_database_url=""),
    )
    monkeypatch.setattr(
        sys,
        "argv",
        ["agent-operations", "restore-postgresql", str(archive)],
    )

    try:
        operations_cli.main()
    except SystemExit as exc:
        assert exc.code == 2
    else:
        raise AssertionError("An empty PostgreSQL target must be rejected.")

    assert "requires AGENT_RESTORE_DATABASE_URL" in capsys.readouterr().err
