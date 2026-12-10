# Retention, backups, and recovery

## Retention

The scheduled `RetentionService` runs at startup and then every
`AGENT_RETENTION_INTERVAL_HOURS` (default 24). It uses the approved policies:

- Workflow runs, agent workflows/activity, and tool executions:
  `AGENT_EXECUTION_RETENTION_DAYS` (90 days).
- Conversations and their turns: `AGENT_CONVERSATION_RETENTION_DAYS` (90 days).
- Knowledge and long-term memories: `AGENT_MEMORY_RETENTION_DAYS` (90 days).

Records older than their cutoff are removed tenant-by-tenant. Workflow child
steps, approvals, and decisions are removed through their foreign-key cascades;
conversation turns and agent activity are removed with their parent records.
Expired SQLite vector entries are deleted with their memory rows. Retention is
system-wide, while each SQL operation contains an explicit tenant predicate.

Set `AGENT_RETENTION_DRY_RUN=true` to report candidate counts without deleting.
The `GET /api/operations/status` endpoint shows the latest in-process run. Logs
include completion time, dry-run state, and per-table counts. To run a one-off
dry run from `backend/`:

```powershell
.\.venv\Scripts\python.exe -m app.operations.cli retention --dry-run
```

To run cleanup immediately:

```powershell
.\.venv\Scripts\python.exe -m app.operations.cli retention
```

The system time and database clock should be synchronized. Expiration uses
UTC timestamps and a strict `created_at < cutoff` / `updated_at < cutoff`
boundary. Approval and execution audit history is retained with its workflow
for the approved execution-retention duration.

Workflow executions have a configurable timeout
(`AGENT_WORKFLOW_TIMEOUT_SECONDS`, default 300) and a per-backend-process
concurrency limit (`AGENT_WORKFLOW_MAX_CONCURRENCY`, default 10). The limit is
not shared across multiple backend processes or replicas; scale and capacity
must be load-tested before increasing deployment concurrency.

An actively executing workflow can be cancelled; the in-process graph task is
cancelled and its running step is marked cancelled. A process restart marks
previously running work interrupted; it is not resumed automatically and must
be explicitly retried. Cancellation cannot reverse an external side effect
that completed before the cancellation was accepted.

## Backups

The application attempts an initial backup on production startup and schedules
subsequent backups every `AGENT_BACKUP_INTERVAL_HOURS` (default 24). It prunes
recognized backups older than `AGENT_BACKUP_RETENTION_DAYS` (30 days). Set
`AGENT_BACKUP_DIRECTORY` to persistent storage; Docker Compose mounts a named
volume at `/var/backups/agent-platform`.

- SQLite uses SQLite's online backup API and runs `PRAGMA integrity_check`.
- PostgreSQL invokes `pg_dump` in custom format, then validates the archive with
  `pg_restore --list`. Both client tools must be installed. The container
  installs `postgresql-client`.
- Failures are logged with a non-zero command result or a sanitized operational
  error. A failed operation does not report a successful backup.

Create a one-off backup:

```powershell
cd agent_platform\backend
.\.venv\Scripts\python.exe -m app.operations.cli backup
```

Restore a SQLite backup to a **new path** (the command refuses to overwrite an
existing database):

```powershell
cd agent_platform\backend
.\.venv\Scripts\python.exe -m app.operations.cli restore-sqlite `
  .\data\backups\agent-platform-<timestamp>-<id>.sqlite3 `
  .\data\restored-agent-platform.db
```

For PostgreSQL, restore the custom archive into a new, empty database after
provisioning a target database and confirming the restore identity can create
the `vector` extension. The restore implementation validates the archive,
refuses a target containing user tables/views, creates the extension, then runs
`pg_restore --no-owner --exit-on-error`. It does not create or drop databases.
Set the target URL through the environment rather than a command-line argument:

```powershell
$env:AGENT_RESTORE_DATABASE_URL = "postgresql+psycopg://<user>:<password>@<host>:5432/agent_platform_restore"
.\.venv\Scripts\python.exe -m app.operations.cli restore-postgresql `
  .\data\backups\agent-platform-<timestamp>-<id>.dump
Remove-Item Env:\AGENT_RESTORE_DATABASE_URL
```

Run application migrations and validate health against the restored database
before switching traffic. Keep production credentials in a secret manager or
deployment environment; never put them in the backup command line or source.

PostgreSQL backup and restore are automated by the operations service and CLI.
Their command construction, archive check, target safety, and error handling
have unit tests with mocked PostgreSQL utilities. SQLite backup/restore and
retention behavior have local tests. Live PostgreSQL dump/restore has not been
verified without a PostgreSQL test instance.

The application scheduler performs one initial retention run and then a daily
run by default; production also attempts an initial backup and then daily
backups. Shutdown waits for any in-flight database operation before disposing
the SQLAlchemy engine. The scheduler is per application process, so production
should run a single designated scheduler instance or use an external scheduler
before scaling backend replicas.

## Approval operations

Configure `AGENT_OIDC_ROLES_CLAIM` (default `roles`) and
`AGENT_OIDC_APPROVER_ROLE` (default `approver`). The verified token must contain
the exact role as a string or an element in a string array. Missing/malformed
role claims are denied with HTTP 403. The browser hides approval actions for
non-approvers, but this is only a usability guard; the backend enforces every
decision. Unauthenticated requests receive 401. Cross-tenant record operations
remain not-found and cannot mutate data.

When authentication is disabled for local development, the application uses
the explicitly synthetic `local-development` principal. This is a demo-only
behavior and is rejected by production configuration.
