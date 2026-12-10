import argparse
import logging
from pathlib import Path

from app.core.config import get_settings
from app.db import create_database, initialize_database
from app.operations.backup import (
    BackupService,
    restore_postgresql_backup,
    restore_sqlite_backup,
)
from app.operations.retention import RetentionService


def main() -> None:
    parser = argparse.ArgumentParser(description="Database backup and retention operations.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("backup", help="Create and verify a database backup.")
    retention = commands.add_parser("retention", help="Run the retention cleanup once.")
    retention.add_argument("--dry-run", action="store_true", help="Report candidates without deleting.")
    restore = commands.add_parser("restore-sqlite", help="Restore a SQLite backup to a new database path.")
    restore.add_argument("backup", type=Path)
    restore.add_argument("destination", type=Path)
    restore_postgresql = commands.add_parser(
        "restore-postgresql",
        help="Restore a PostgreSQL archive to an empty target database.",
    )
    restore_postgresql.add_argument("backup", type=Path)
    arguments = parser.parse_args()
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )

    if arguments.command == "restore-sqlite":
        restore_sqlite_backup(arguments.backup, arguments.destination)
        print(f"Restored SQLite backup to {arguments.destination.resolve()}")
        return
    if arguments.command == "restore-postgresql":
        settings = get_settings()
        database_url = (
            settings.restore_database_url.get_secret_value()
            if settings.restore_database_url is not None
            else ""
        )
        if not database_url.strip():
            parser.error(
                "restore-postgresql requires AGENT_RESTORE_DATABASE_URL to identify an empty PostgreSQL database."
            )
        restore_postgresql_backup(
            arguments.backup,
            database_url,
            timeout_seconds=settings.backup_timeout_seconds,
        )
        print("Restored and verified PostgreSQL backup to the configured target.")
        return

    settings = get_settings()
    engine, session_factory = create_database(settings)
    try:
        if arguments.command == "backup":
            backup = BackupService(settings, engine).create_backup()
            print(f"Backup created and verified: {backup}")
            return
        initialize_database(engine)
        result = RetentionService(settings, session_factory).run_once(
            dry_run=True if arguments.dry_run else None
        )
        print(result)
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
