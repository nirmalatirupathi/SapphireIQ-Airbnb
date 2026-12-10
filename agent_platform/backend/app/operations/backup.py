import logging
import os
import shutil
import sqlite3
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from sqlalchemy.engine import Engine, make_url
from sqlalchemy import create_engine, text

from app.core.config import Settings

logger = logging.getLogger(__name__)
_BACKUP_PREFIX = "agent-platform-"


class BackupError(RuntimeError):
    pass


class BackupService:
    def __init__(self, settings: Settings, engine: Engine) -> None:
        self._settings = settings
        self._engine = engine
        self.last_backup = self._latest_backup()
        self.last_error: str | None = None

    def _latest_backup(self) -> dict[str, str] | None:
        directory = Path(self._settings.backup_directory).expanduser().resolve()
        if not directory.exists():
            return None
        candidates = [
            path
            for path in directory.iterdir()
            if path.is_file()
            and path.name.startswith(_BACKUP_PREFIX)
            and path.suffix in {".sqlite3", ".dump"}
        ]
        if not candidates:
            return None
        latest = max(candidates, key=lambda path: path.stat().st_mtime)
        return {
            "path": str(latest),
            "created_at": datetime.fromtimestamp(
                latest.stat().st_mtime, timezone.utc
            ).isoformat(),
            "status": "present",
        }

    def create_backup(self, now: datetime | None = None) -> Path:
        created_at = now or datetime.now(timezone.utc)
        if created_at.tzinfo is None:
            raise ValueError("Backup timestamp must include a timezone.")
        directory = Path(self._settings.backup_directory).expanduser().resolve()
        directory.mkdir(parents=True, exist_ok=True)
        stamp = created_at.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        extension = ".sqlite3" if self._engine.dialect.name == "sqlite" else ".dump"
        destination = directory / f"{_BACKUP_PREFIX}{stamp}-{uuid4().hex[:8]}{extension}"
        temporary = destination.with_name(destination.name + ".tmp")
        try:
            if self._engine.dialect.name == "sqlite":
                self._create_sqlite_backup(temporary)
            elif self._engine.dialect.name == "postgresql":
                self._create_postgresql_backup(temporary)
            else:
                raise BackupError(
                    f"Database backend {self._engine.dialect.name!r} is not supported for backups."
                )
            temporary.replace(destination)
            self.prune(created_at)
        except Exception:
            temporary.unlink(missing_ok=True)
            raise

        self.last_backup = {
            "path": str(destination),
            "created_at": created_at.isoformat(),
            "status": "verified",
        }
        self.last_error = None
        logger.info(
            "Database backup created and integrity-verified",
            extra={"backup_path": str(destination), "database_backend": self._engine.dialect.name},
        )
        return destination

    def _create_sqlite_backup(self, destination: Path) -> None:
        source = self._engine.raw_connection()
        target = sqlite3.connect(destination)
        try:
            source.driver_connection.backup(target)
            target.commit()
            check = target.execute("PRAGMA integrity_check").fetchone()
            if check is None or check[0] != "ok":
                raise BackupError("SQLite backup integrity check failed.")
        finally:
            target.close()
            source.close()

    def _create_postgresql_backup(self, destination: Path) -> None:
        executable = shutil.which("pg_dump")
        restore_executable = shutil.which("pg_restore")
        if not executable or not restore_executable:
            raise BackupError(
                "PostgreSQL backups require both pg_dump and pg_restore on PATH."
            )
        url = make_url(self._engine.url)
        environment = os.environ.copy()
        if url.password is not None:
            environment["PGPASSWORD"] = url.password
        for key, env_name in (
            ("host", "PGHOST"),
            ("port", "PGPORT"),
            ("username", "PGUSER"),
            ("database", "PGDATABASE"),
        ):
            value = getattr(url, key)
            if value is not None:
                environment[env_name] = str(value)
        sslmode = url.query.get("sslmode")
        if sslmode:
            environment["PGSSLMODE"] = str(sslmode)

        result = subprocess.run(
            [executable, "--format=custom", "--no-owner", "--file", str(destination)],
            capture_output=True,
            text=True,
            timeout=self._settings.backup_timeout_seconds,
            check=False,
            env=environment,
        )
        if result.returncode:
            logger.error("pg_dump failed with exit code %s", result.returncode)
            raise BackupError(f"pg_dump failed with exit code {result.returncode}.")
        verification = subprocess.run(
            [restore_executable, "--list", str(destination)],
            capture_output=True,
            text=True,
            timeout=self._settings.backup_timeout_seconds,
            check=False,
            env=environment,
        )
        if verification.returncode:
            logger.error("pg_restore could not verify backup; exit code %s", verification.returncode)
            raise BackupError("pg_restore could not verify the PostgreSQL backup.")

    def prune(self, now: datetime | None = None) -> list[Path]:
        current = now or datetime.now(timezone.utc)
        cutoff = current - timedelta(days=self._settings.backup_retention_days)
        directory = Path(self._settings.backup_directory).expanduser().resolve()
        if not directory.exists():
            return []
        deleted: list[Path] = []
        for path in directory.iterdir():
            if (
                path.is_file()
                and path.name.startswith(_BACKUP_PREFIX)
                and path.suffix in {".sqlite3", ".dump"}
                and datetime.fromtimestamp(path.stat().st_mtime, timezone.utc) < cutoff
            ):
                path.unlink()
                deleted.append(path)
        if deleted:
            logger.info(
                "Expired database backups pruned",
                extra={"backup_pruned_count": len(deleted)},
            )
        return deleted


def restore_sqlite_backup(backup_path: Path, destination: Path) -> None:
    backup = backup_path.resolve()
    target = destination.resolve()
    if not backup.is_file():
        raise BackupError("SQLite backup file does not exist.")
    if backup == target:
        raise BackupError("Restore destination must differ from the backup file.")
    if target.exists():
        raise BackupError(
            "Restore destination already exists; restore to a new path to avoid overwriting data."
        )
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_name(target.name + ".restore.tmp")
    try:
        source = sqlite3.connect(backup)
        try:
            check = source.execute("PRAGMA integrity_check").fetchone()
            if check is None or check[0] != "ok":
                raise BackupError("SQLite backup integrity check failed.")
            restored = sqlite3.connect(temporary)
            try:
                source.backup(restored)
                restored.commit()
                restored_check = restored.execute("PRAGMA integrity_check").fetchone()
                if restored_check is None or restored_check[0] != "ok":
                    raise BackupError("Restored SQLite database failed its integrity check.")
            finally:
                restored.close()
        finally:
            source.close()
        temporary.replace(target)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise
    logger.info(
        "SQLite backup restored to a new database path",
        extra={"restore_destination": str(target)},
    )


def restore_postgresql_backup(
    backup_path: Path,
    database_url: str,
    timeout_seconds: int = 300,
) -> None:
    backup = backup_path.resolve()
    if not backup.is_file() or backup.suffix != ".dump":
        raise BackupError("PostgreSQL backup must be an existing .dump file.")
    if timeout_seconds < 1:
        raise ValueError("Restore timeout must be a positive number of seconds.")

    url = make_url(database_url)
    if url.get_backend_name() != "postgresql":
        raise BackupError("PostgreSQL restore requires a PostgreSQL target URL.")
    restore_executable = shutil.which("pg_restore")
    if not restore_executable:
        raise BackupError("PostgreSQL restore requires pg_restore on PATH.")

    environment = os.environ.copy()
    if url.password is not None:
        environment["PGPASSWORD"] = url.password
    for key, env_name in (
        ("host", "PGHOST"),
        ("port", "PGPORT"),
        ("username", "PGUSER"),
        ("database", "PGDATABASE"),
    ):
        value = getattr(url, key)
        if value is not None:
            environment[env_name] = str(value)
    sslmode = url.query.get("sslmode")
    if sslmode:
        environment["PGSSLMODE"] = str(sslmode)

    archive_check = subprocess.run(
        [restore_executable, "--list", str(backup)],
        capture_output=True,
        text=True,
        timeout=timeout_seconds,
        check=False,
        env=environment,
    )
    if archive_check.returncode:
        logger.error(
            "pg_restore could not validate the archive; exit code %s",
            archive_check.returncode,
        )
        raise BackupError("PostgreSQL backup archive validation failed.")

    target_url = url.update_query_dict(
        {"connect_timeout": str(min(timeout_seconds, 30))}
    )
    target_engine = create_engine(target_url)
    try:
        with target_engine.begin() as connection:
            connection.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            has_user_objects = connection.scalar(
                text(
                    "SELECT EXISTS ("
                    "SELECT 1 FROM pg_catalog.pg_class AS c "
                    "JOIN pg_catalog.pg_namespace AS n "
                    "ON n.oid = c.relnamespace "
                    "WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') "
                    "AND n.nspname NOT LIKE 'pg_%' "
                    "AND c.relkind IN ('r', 'p', 'v', 'm', 'f')"
                    ")"
                )
            )
            if has_user_objects:
                raise BackupError(
                    "PostgreSQL restore target must not contain user tables or views."
                )
    finally:
        target_engine.dispose()

    result = subprocess.run(
        [
            restore_executable,
            "--no-owner",
            "--exit-on-error",
            "--dbname",
            url.database or "",
            str(backup),
        ],
        capture_output=True,
        text=True,
        timeout=timeout_seconds,
        check=False,
        env=environment,
    )
    if result.returncode:
        logger.error("pg_restore failed with exit code %s", result.returncode)
        raise BackupError(f"PostgreSQL restore failed with exit code {result.returncode}.")
    logger.info(
        "PostgreSQL backup restored to an empty target database",
        extra={"restore_database": url.database},
    )
