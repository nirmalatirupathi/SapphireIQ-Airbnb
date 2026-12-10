# Testing

## Backend

From `agent_platform/backend`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m pip check
```

The suite covers agent coordination, tool validation and execution, workflow
state and decisions, tenant isolation, OIDC validation, approval gates,
SQLite migrations, retention boundaries and tenant scoping, and SQLite backup
integrity/restore.

## Frontend

From `agent_platform/frontend`:

```powershell
npm test -- --run
npm run lint
npm run build
```

Tests use Vitest and Testing Library. The build performs the TypeScript project
check before Vite production bundling.

## Environment-dependent checks

Set `AGENT_DATABASE_URL` to a disposable PostgreSQL instance with pgvector to
test migrations and vector queries on the production database engine. Install
Docker to run `docker compose config`, `docker compose build`, and the Compose
integration checks. Use a configured OIDC provider and test credentials to
verify JWKS retrieval/rotation and the exact tenant/approver claims. Never run
destructive migration or restore tests against user data.

The project has not yet demonstrated a 10-run concurrency capacity target or a
cloud deployment. Report unavailable infrastructure as NOT VERIFIED rather
than treating SQLite tests as PostgreSQL evidence.

Normal `pytest` runs mock Tavily and Open-Meteo HTTP and must not use the
network. Optional live smoke checks are documented in the README and should be
run only when explicitly verifying a real provider.

## Latest validation results

Validation completed on 2026-11-06:

- Backend: `.\.venv\Scripts\python.exe -m pytest -q` — **105 passed**.
- Targeted production allowlist regression:
  `.\.venv\Scripts\python.exe -m pytest -q tests\test_tenant_security.py::test_production_requires_explicit_cors_and_host_allowlists`
  — **1 passed**. This test disables dotenv loading and removes inherited
  `AGENT_*` variables; production validation remains unchanged.
- Backend dependencies: `.\.venv\Scripts\python.exe -m pip check` — **no broken
  requirements found**.
- Frontend: `npm.cmd test` — **17 passed across 5 test files**;
  `npm.cmd run lint` — **passed**; `npm.cmd run build` — **passed**.
- The frontend test verifies that Web Research is displayed as unavailable
  without a search key and that a successful mocked Open-Meteo execution result
  is displayed. The production build emits a non-failing advisory for a
  minified JavaScript chunk larger than 500 kB.
- These are automated/mock checks, not live provider verification. No live
  Tavily request was made, so live Web Research is **NOT VERIFIED**.
