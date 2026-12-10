# OCI deployment

The repository includes an OCI-compatible backend image, a static frontend
image served by Nginx, and a Docker Compose baseline with PostgreSQL/pgvector.
Cloud host selection is intentionally provider-neutral. No image build or
cloud deployment is claimed until run in an environment with Docker and a
configured OIDC/LLM provider.

## Configure

1. Copy `.env.compose.example` to `.env`.
2. Replace the PostgreSQL password with a strong random URL-safe value. If it
   contains reserved URL characters, percent-encode it in
   `AGENT_DATABASE_URL`.
3. Configure the OIDC issuer, audience, JWKS endpoint, tenant claim, roles
   claim, and approver role with the identity provider.
4. Register the frontend public client as an authorization-code/PKCE SPA. Add
   the exact `VITE_OIDC_REDIRECT_URI` and
   `VITE_OIDC_POST_LOGOUT_REDIRECT_URI` to its allowed redirect URIs.
5. Add the public frontend origin to `AGENT_CORS_ORIGINS` and its host name to
   `AGENT_ALLOWED_HOSTS`. These are JSON arrays.
6. Configure `AGENT_OPENAI_API_KEY`, or explicitly choose another supported
   production provider. Production refuses mock LLM/auth and SQLite.
7. Verify that `AGENT_DATABASE_URL` points to the Compose `postgres` service
   and uses credentials matching `POSTGRES_USER`, `POSTGRES_PASSWORD`, and
   `POSTGRES_DB`.
8. Leave `AGENT_RESTORE_DATABASE_URL` empty for normal startup. For a restore,
   set it only to a pre-created, empty PostgreSQL database and invoke the
   `restore-postgresql` operations command.

The SPA client ID, issuer URL, redirect URLs, and role claim names are public
configuration. Do not put an OIDC client secret in Vite variables; the browser
is a public client and uses PKCE.

## Start and inspect

```powershell
docker compose config
docker compose build
docker compose up -d
docker compose ps
docker compose logs -f backend
```

Open `http://localhost:8080` (or the configured `FRONTEND_PORT`). Nginx serves
the built SPA and proxies `/api/` to FastAPI. PostgreSQL data and backup files
use named persistent volumes. The backend runs as a non-root user and applies
Alembic migrations during initialization. Health checks gate startup:
PostgreSQL readiness → backend DB readiness → frontend availability.

## Stop and rollback

```powershell
docker compose down
```

This preserves named volumes. Do not use `docker compose down -v` unless
deleting the database and backup volumes is explicitly intended. Before
upgrading, take a verified backup and record the current image tag. To roll
back, deploy the prior image and follow the database migration compatibility
policy; do not assume a downgrade is safe. Restore into a new database first
and validate before switching.

## External validation still required

- Build and run both images with Docker.
- Validate the Compose PostgreSQL service and live Alembic/pgvector path.
- Verify OIDC discovery/JWKS and real approver role claims.
- Exercise backup/restore on the target PostgreSQL version.
- Deploy to the chosen host and verify TLS, secrets, persistence, and recovery.
- Load-test the 10-concurrent-workflow design target.
