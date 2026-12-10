# Backend

FastAPI, LangChain/LangGraph, SQLAlchemy, and Alembic backend. From this
directory on Windows:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python -m uvicorn app.main:app --reload
```

Default development mode uses SQLite, mock LLM, and local-development
authentication. Production mode requires OIDC, PostgreSQL, explicit CORS/host
allowlists, and a real LLM provider. Workflow/tool approval requires the
configured OIDC role claim in OIDC mode.

Run tests with `python -m pytest -q`. Run the operational CLI from this
directory:

```powershell
python -m app.operations.cli retention --dry-run
python -m app.operations.cli retention
python -m app.operations.cli backup
python -m app.operations.cli restore-sqlite <backup-file> <new-database-path>
```

API docs are served at `/docs`. See [../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md),
[../docs/OPERATIONS.md](../docs/OPERATIONS.md), and
[../docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md).
