# Milestone Progress

## Latest validation checkpoint — 2026-11-06

- Backend full suite: `.\.venv\Scripts\python.exe -m pytest -q` — **105 passed**.
- Production CORS/host allowlist isolation regression — **1 passed**; it skips
  dotenv loading and clears inherited `AGENT_*` variables for this test only.
  Production validation was not weakened.
- Backend dependency check: `.\.venv\Scripts\python.exe -m pip check` — **no
  broken requirements found**.
- Frontend: `npm.cmd test` — **17 passed across 5 files**;
  `npm.cmd run lint` — **passed**; `npm.cmd run build` — **passed**.
- The Tools page test confirmed Web Research shows unavailable without a search
  key and Weather shows available with a successful mocked Open-Meteo execution
  result. The build emitted a non-failing advisory that the minified JavaScript
  chunk exceeds 500 kB.
- Live Tavily integration: **NOT VERIFIED**; no live request was made. Mocked
  execution and UI results do not demonstrate a real provider response.

## Milestone 1 — Agent Foundation Development

Status: **PASS — preserved and integrated with Milestone 3.**

| Requirement | Status | Evidence |
|---|---|---|
| Python environment and dependency manifest | PASS | Backend virtual environment and `requirements.txt`; LangChain dependencies remain present |
| FastAPI health and chat APIs | PASS | Health and chat APIs are covered by regression and integration tests |
| Environment-backed configuration and secret handling | PASS | Pydantic Settings and `.env.example`; secret values are not returned by APIs |
| Mock and optional real LLM provider | PASS | Mock mode requires no key; Decision Agent uses the provider abstraction; missing OpenAI key is tested |
| Reusable prompts and foundational agent service | PASS | Foundation prompt and `FoundationAgent` remain; coordinated chat now completes through four specialist agents |
| Pydantic schemas, logging, and exception handling | PASS | Request validation, provider errors, and general API errors are exercised |
| Responsive application shell, overview, and chat UI | PASS | React/TypeScript UI and accessible navigation remain functional |
| Message submission, loading, error, and clear/new conversation states | PASS | Frontend tests pass; clearing chat starts a new thread while retaining saved history for memory management |
| Frontend/backend integration | PASS | Live chat request completed through the Vite proxy and displayed tool and agent activity |

## Milestone 2 — Tool Integration & Action Execution

Status: **PASS — preserved and available to the Research Agent and chat.**

| Requirement | Status | Evidence |
|---|---|---|
| Five custom tools with input validation | PASS | Calculator, web research, task database query, weather, and enterprise tasks have independent validation tests |
| Tool registry and descriptions | PASS | Allow-listed registry and API schema tests |
| Intelligent tool selection and execution | PASS | Existing selector tests and coordinated calculator chat test |
| Safe query restrictions, timeouts, retries, and output validation | PASS | Parameterized task-only queries, no shell tool, bounded tool execution, transient retry, and invalid-output tests |
| Persisted tool execution monitoring | PASS | Tool status, duration, attempts, errors, and SQLite history are covered by tests |
| Tool Integration page and chat activity | PASS | Existing frontend tests pass; prior live browser audit exercised tool forms, output, and execution history |
| External live search/weather provider calls | NOT VERIFIED | Provider credentials were not supplied; unavailable-key paths and mocked HTTP transports are tested |

## Milestone 3 — Agent Coordination & Memory Systems

Status: **PASS — implemented and locally verified; limitations are noted below.**

| Requirement | Status | Evidence |
|---|---|---|
| Planning Agent | PASS | Independently tested; creates objective, four-step plan, required agent list, and Research handoff |
| Research Agent | PASS | Independently tested; invokes registered tools and retrieves relevant saved memory |
| Analysis Agent | PASS | Independently tested; identifies evidence, risks, and opportunities |
| Decision Agent | PASS | Independently tested; uses shared context and configured LLM provider to produce recommendation and reasoning |
| LangGraph orchestration | PASS | Four sequential nodes in a compiled `StateGraph`; chat integration test verifies execution order |
| Structured agent communication and shared context | PASS | Typed agent result contracts, merged graph state, explicit handoff targets, and persisted intermediate outputs |
| Workflow state and execution tracking | PASS | Workflow and per-agent status, timestamps, inputs, outputs, handoffs, and errors are stored in SQLite and exposed by API |
| Failure handling | PASS | A failing Decision provider returns HTTP 502 and persists a failed workflow/activity; tool failures remain visible to agents |
| Persistent short-term conversation memory | PASS | User/assistant turns persist per conversation; later chat calls retrieve prior turns; application-instance test verifies stored history |
| Long-term knowledge and execution memory | PASS | User-saved knowledge, “Remember …” requests, and workflow summaries are persisted |
| Vector storage and relevant retrieval | PASS | `sqlite-vec` cosine nearest-neighbor table; backend test verifies matching query scores and memory persists across application instances |
| Agent Management page | PASS | Displays all four responsibilities, active state, execution counts, and recent activity from API |
| Agent Collaboration page | PASS | Shows persisted execution sequence, handoffs, intermediate structured output, and final Decision result |
| Memory Management page | PASS | Browses conversation history, searches and inspects memory relevance/details, adds knowledge, and provides two-step deletion |
| API integration and frontend tests | PASS | Agent, execution, conversation, knowledge, and deletion APIs are exercised; all frontend page flows are component-tested |
| Live browser workflow and memory retrieval | PASS | Calculator chat returned 437 with four completed agents and sequential handoffs; a follow-up retrieved prior execution context; a saved knowledge record survived a backend restart and was retrieved by chat |

### Verification results

- Latest complete test totals and commands are recorded in the 2026-11-06
  validation checkpoint above.
- Final live integration verification (2026-11-05): **PASS** for chat submission and calculator output (`19 * 23 = 437`), all four agents completing with Planning → Research → Analysis → Decision handoffs, collaboration/activity monitoring, and follow-up retrieval of prior conversation/execution context.
- Short-term memory: **PASS**; two chat turns persisted as four ordered user/assistant messages, remained available after backend restart, and were displayed by Memory Management. A subsequent turn used the same conversation; the backend loaded that conversation's saved turns for the workflow.
- Long-term memory: **PASS**; a unique knowledge record survived restarting the backend against the same SQLite database, scored 0.748 for a relevant search, and was returned in the post-restart chat response.
- Memory APIs and UI: **PASS**; conversation listing/details and knowledge save/search/details were exercised. The UI's two-step conversation and knowledge deletions were confirmed absent through the APIs.
- Existing pages: **PASS**; Overview showed a connected backend, Chat completed the coordinated workflow, and Tools executed `12 * 12 = 144` and updated execution history.
- Frontend/backend proxy and API health: **PASS**; the isolated Vite page and FastAPI health endpoint responded successfully throughout the live flow.
- Live integration used isolated ports **8002** and **5175** with a dedicated verification database; existing application data was not used for these tests.
- Live OpenAI, Tavily-compatible web search, and Open-Meteo provider calls:
  **NOT VERIFIED** by the current automated validation; no live Tavily request
  was made.
- Long-term storage: an automated test created a vector memory with one app instance and retrieved it with another using the same SQLite file.
- Dependency consistency: `python -m pip check` reported no broken requirements.

### Implementation boundaries

- Default vectors use deterministic local 384-dimensional token/character hashes with cosine similarity. This is lightweight, persistent vector retrieval but is approximate and lexical; pretrained semantic embeddings are **NOT IMPLEMENTED**.
- Live OpenAI, Tavily-compatible search, and Open-Meteo requests were **NOT
  VERIFIED** by automated tests. Mock mode and unavailable-key paths are tested.
- Memory and execution APIs have no user authentication or tenant isolation; this is a local development project.
- Milestone 4 workflow automation, dashboard analytics, and deployment are **NOT IMPLEMENTED** and were not started.

## Milestone 4 Readiness Audit — 2026-11-05

**Historical readiness snapshot (before Milestone 4 implementation was authorized).** Statuses below describe the repository at the time of this audit; the current implementation and validation results are recorded in the later checkpoint section. No production, cloud, or load-test environment was available during that snapshot.

### Requirement-by-requirement status

| Milestone 4 area | Status | Existing evidence and remaining gap |
|---|---|---|
| Complex multi-agent workflow orchestration | PARTIAL | LangGraph runs and persists the four existing agents in a fixed Planning → Research → Analysis → Decision sequence. No configurable workflow definitions, branches, parallel steps, human approvals, cancellation, durable graph checkpoints/resume, or workflow-level retry policy exist. |
| Workflow automation | NOT IMPLEMENTED | Chat initiates one synchronous fixed graph per request. There are no workflow CRUD/activation APIs, trigger rules, schedules, background workers, or automation-management UI. |
| End-to-end task execution | PARTIAL | Chat selects and executes at most one matching registered tool; the enterprise-task tool persists simulated business tasks. There is no multi-step business workflow, execution authorization/approval, idempotency contract, or recovery/resume mechanism. |
| Decision recommendations and results | PARTIAL | The Decision Agent produces a recommendation and reasoning using current shared evidence; a workflow result is persisted. There is no separately managed decision record/lifecycle, alternatives and scoring contract, approval/rejection path, or outcome feedback loop. |
| REST API completeness and reliability | PARTIAL | Typed FastAPI health, chat, agent, execution, memory, and tool endpoints exist, with input validation and explicit error responses. Workflow-definition, dashboard aggregation, and decision-management APIs are absent. APIs have no version prefix, authentication/tenant authorization, rate limiting, idempotency, cursor pagination/filtering, or documented compatibility policy. |
| Execution history | PARTIAL | Tool runs and workflow/agent activities persist status, timestamps, inputs, outputs, and errors; recent records are readable in the UI. A 90-day retention target is approved but not implemented. Filtering/export and operational pagination beyond bounded `limit` parameters are absent. |
| Monitoring dashboard and analytics | PARTIAL | Overview reports API/provider status and session message count; Agent Management and Collaboration expose recent activities and traces; Tools shows recent tool executions. No aggregated historical KPIs, trend charts, latency/error distributions, time filters, alerts, or metrics/telemetry export exist. Recharts is installed but no chart component is currently used. |
| Settings management | NOT IMPLEMENTED | Provider, database, CORS, and tool settings are environment-backed; there is no Settings page or safe runtime configuration management. |
| Cloud deployment readiness | NOT IMPLEMENTED | No Dockerfile, Compose file, hosting manifest, CI/CD workflow, or production runbook is present. The documented setup is local development and Vite proxies to localhost. SQLite, import-time schema creation, SQLite-only vector search, and development CORS defaults need an explicit production strategy before deployment. |
| Performance testing and optimization | NOT VERIFIED | Current tests are functional/unit/API tests. No load/concurrency tests, latency or throughput budgets, profiling, memory-growth checks, or capacity validation were found. Existing query paths and synchronous SQLAlchemy calls in request/workflow paths should be measured before scaling. |

### Existing features to reuse

- The compiled LangGraph, typed agent result contracts, explicit handoff metadata, and shared workflow context are the starting point for richer workflows; preserve the current chat graph as the regression path.
- `MemoryStore` and SQLAlchemy records already persist workflow executions, agent activities, tool executions, conversation turns, and knowledge.
- The tool registry already validates inputs and outputs, enforces per-tool timeouts, retries selected external calls, and records execution status/duration.
- Existing FastAPI schemas, error handlers, OpenAPI generation, typed frontend API client, reusable application shell, and API-backed operation pages provide integration patterns.
- Agent Management, Collaboration, Memory Management, and Tool Integration are functional monitoring/management surfaces, but do not replace the required analytics dashboard or automation builder.
- Mock LLM mode and provider transport injection enable deterministic integration tests without paid API keys.

### Security, configuration, reliability, and operations gaps

- **Deployment blocker:** no authentication, authorization, tenant boundary, or API rate limiting protects conversation, execution, task, or memory data. Define a deployment threat model and enforce access boundaries before exposing the service publicly.
- **Data lifecycle:** a 90-day retention target is approved for workflow, agent-activity, and tool-execution records but is not implemented. Conversation/knowledge retention, backup, and restore policies remain open.
- **Configuration:** `environment` is configured but does not select production-safe defaults; CORS defaults are development origins. Add explicit production validation and keep credentials in a managed secret store for deployed environments.
- **Database operations:** tables are created with `metadata.create_all` rather than versioned migrations. SQLite-specific `sqlite-vec` initialization/search is not a tested production database portability layer; changing the database URL does not establish equivalent vector retrieval or concurrency behavior.
- **Request reliability:** chat orchestration is synchronous from the caller's perspective and has no persisted job/queue, cancellation, idempotency, or resume path. A client timeout/retry can repeat tool actions.
- **Operational visibility:** logs exist, but there are no structured metrics, tracing, readiness/dependency checks, alerting, or service-level objectives. `/api/health` reports application status, not database/provider readiness.
- **External integrations:** live provider calls remain unverified without credentials; configure secret handling, timeout budgets, provider failure policy, and safe outbound-network policy for deployment.

### Prioritized implementation plan (approval required before starting)

| Priority | Task | Acceptance criteria |
|---|---|---|
| P0 — contract/design | **COMPLETE — approved 2026-11-05.** | Provider-neutral multi-tenant OIDC/JWKS; human approval before every automated mutation; OCI container baseline with cloud provider deferred; 90-day workflow/agent/tool execution, conversation, and knowledge retention; daily backups retained 30 days; initial design target of 10 concurrent workflow runs (not a capacity claim). |
| P1 — production safety foundation | **IN PROGRESS — authorized for Milestone 4.** | OIDC tenant context, tenant-scoped ORM access, versioned SQLite migrations, PostgreSQL/pgvector configuration, and production setting validation are implemented. Role-based approver authorization, retention enforcement, backup/restore operations, and live PostgreSQL verification remain open. |
| P2 — workflow automation and execution | Add versioned workflow definitions, validated steps/triggers, durable execution jobs/checkpoints, idempotent tool actions, and explicit retry/cancel/resume semantics. | API and UI can create/validate/activate/run a multi-step workflow; execution survives process restart, duplicate requests do not repeat side effects, and failures can be inspected/recovered with an audit trail. |
| P3 — decision lifecycle and APIs | Add stable versioned contracts for workflow and decision lifecycle, approvals/outcomes, pagination/filtering, and compatibility/error documentation. | OpenAPI contract tests cover CRUD/run/status and decision transitions; validation, authorization, idempotency, pagination, and provider/tool failures have integration coverage. |
| P4 — monitoring and dashboard | Add server-side aggregates and UI visualizations for executions, agent/tool latency, success/failure, volume, and workflow status with time filters and empty/error/loading states. | Metrics reconcile against persisted sample executions; filters update results; tests cover API aggregates and chart rendering; sensitive fields are not exposed in aggregate responses. |
| P5 — deployment and performance | Add the selected container/hosting/CI configuration, production runbook, dependency/database health checks, and repeatable load tests; optimize only measured bottlenecks. | Clean deployment starts with managed configuration and migrations; health checks detect dependency failures; a documented load profile meets agreed latency/error/resource budgets without data corruption. |

### Stage 1 — workflow contract and acceptance scenarios

**Status: COMPLETE — contract approved 2026-11-05.** This records the agreed contract. Full Milestone 4 implementation was subsequently authorized; the current validation checkpoint below supersedes the earlier “not started” statuses.

#### Approved scope and contract

- **Workflow use case:** turn a user-approved business objective into a traceable multi-step run: plan; collect evidence; analyze; produce a structured recommendation; optionally execute explicitly permitted business actions. The existing fixed chat graph remains supported and unchanged as a compatibility path.
- **Initial trigger:** manual start from the application and an authenticated API request. Schedules, webhooks, and unattended triggers are excluded until the security, tenant, and authorization policy is implemented and approved.
- **Orchestration:** a workflow definition is versioned and validated before activation; each run snapshots its definition, inputs, and policy. Steps expose dependencies, status, timestamps, bounded timeout, attempts, outputs, and errors. Independent read-only steps may run concurrently only when dependencies permit; decision generation waits for required evidence.
- **Approval boundary (approved):** every business-side-effecting action in an automated workflow pauses for explicit, authorized approval. No unattended-mutation opt-out. The approval actor and authorization are tenant-scoped. Existing chat/tool behavior is not silently changed.
- **Failure/retry:** only classified transient failures may be retried, with a bounded attempt count and backoff. Validation, authorization, and permanent provider errors are not retried. A failed prerequisite blocks dependent steps; independent safe steps may finish and the run is marked partial/failed with a visible reason. Every attempt is audited.
- **Duplicate submissions:** mutating workflow runs must accept a client idempotency key scoped to the authorized owner; replaying the same key returns the existing run/result and does not repeat side effects.
- **Cancellation and recovery:** cancellation prevents steps not yet started and signals cancellable in-flight work; already committed side effects are recorded and are not represented as rolled back. Persisted state must allow interrupted runs to be inspected and safely resumed/reconciled after a process restart without replaying completed mutations.
- **Decision artifact:** structured recommendation, rationale, evidence/source references, alternatives considered, assumptions, risks, confidence/limitations, suggested next steps, and lifecycle status. Lack of evidence or mock-provider output must be clearly disclosed. Human approval/outcome is recorded separately from the model's recommendation.
- **Deployment target (approved):** establish a platform-neutral OCI container baseline; defer vendor-specific cloud-host selection. Keep SQLite/mock mode for local development and select a production database/vector-search service before deployment.
- **Retention and initial load (approved):** retain workflow, agent-activity, tool-execution, conversation, and knowledge records for 90 days; take daily backups and retain them for 30 days; design for an initial target of 10 concurrent workflow runs. The concurrency target is a design input, not a verified capacity claim.
- **Non-regression:** existing `/api/chat`, registered tool validation/execution, conversation and vector memory, workflow/activity history, and current frontend pages continue to pass their existing tests; new automation runs use additive APIs and UI.

#### Acceptance scenarios for later implementation

| Scenario | Expected result |
|---|---|
| Valid manual run | A saved workflow version starts once, records its input snapshot, follows declared dependencies, generates a structured decision, and exposes the full step trace. |
| Partial evidence failure | An optional research source fails; the failure is recorded, independent safe work finishes, dependent steps follow policy, and the final run clearly labels missing evidence/partial status. |
| Timeout | A step exceeds its configured deadline, is marked timed out with duration/error, dependents are blocked or skipped per policy, and the API/UI return a stable run status without hanging the request. |
| Transient retry | A retryable provider fails transiently then succeeds; attempts/backoff are visible and the step executes no more than the configured maximum. Non-retryable validation/authorization failures are not retried. |
| Duplicate mutation request | Repeating a run request with the same owner-scoped idempotency key returns the original run and creates no duplicate business task/action. |
| Cancellation | A user with permission cancels a running workflow; pending steps do not start, in-flight cancellation is reported accurately, committed actions remain in the audit history, and status is terminal/cancelled. |
| Restart and recovery | Stop the worker after a persisted checkpoint, restart it against the same production-style database, and resume/reconcile the run without duplicating a completed side effect or losing its trace. |
| Approval gate | A mutating step cannot execute before an authorized approval; approve/deny decisions, actor, time, and resulting action status are recorded. |
| Tenant isolation | A user in one tenant cannot list, read, modify, approve, or delete another tenant's workflows, runs, tasks, conversations, memories, or execution records; authorization is enforced on every API operation. |
| Decision lifecycle | A structured recommendation references evidence and alternatives; an authorized reviewer can approve/reject and record the eventual outcome without overwriting the original recommendation. |
| Milestone 1–3 regression | Existing backend and frontend suites pass, and live chat/tool/memory flows retain their current API and UI behavior. |

#### Approved P1 choices

1. Provider-neutral OIDC/JWKS with a tenant claim; production issuer and credentials are deployment configuration.
2. PostgreSQL with pgvector for production; SQLite/`sqlite-vec` remains the local development option.
3. 90-day retention for executions, conversations, and knowledge; daily backups retained 30 days.
4. OCI container baseline; cloud-provider selection remains deferred.

### Readiness risks and dependencies

- Durable job execution and a supported hosting platform remain necessary for reliable recovery, scaling, and deployment.
- Tenant-scoped authentication and ORM/data access are implemented and covered by SQLite tests. Production OIDC/JWKS connectivity and role-based approver authorization are not verified/implemented.
- PostgreSQL/pgvector configuration is present, but no PostgreSQL instance was available to validate migrations, vector search, backups, or concurrency.
- Live OpenAI/search/weather credentials and provider quotas are required for validating production integration behavior; mock-mode tests are not a substitute for provider acceptance tests.
- Analytics currently exposes persisted counts and a bounded in-process request-latency sample; durable cross-worker metrics and agreed SLOs are not verified. The 90-day retention values are configured but cleanup is not implemented.
- The initial design target is 10 concurrent workflow runs; it is not a measured capacity guarantee. Load-test latency/error/resource thresholds and expected concurrent users must be agreed before optimization or capacity claims.

### Readiness audit baseline

- Backend: `python -m pytest -q` — **52 passed**.
- Frontend: `npm test -- --run` — **9 passed**.
- Frontend: `npm run lint` — **passed**.
- Frontend: `npm run build` — **passed**.
- Backend dependencies: `python -m pip check` — **no broken requirements**.
- No load/performance or deployed-environment tests were run; those items remain **NOT VERIFIED**.
- At the time of this historical audit, Milestones 1–3 were not modified and implementation was pending authorization. See the current checkpoint below.

### Commands to run

Backend terminal:

```powershell
cd agent_platform\backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload
```

Frontend terminal:

```powershell
cd agent_platform\frontend
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). Mock mode runs without an
API key. Configuration and optional providers are described in [README.md](./README.md).

### Milestone 4 focused validation checkpoint — 2026-11-05

Feature work was paused for this validation. Results below supersede the historical readiness statuses above.

| Validation item | Result | Evidence / limitation |
|---|---|---|
| Complete backend tests, including Milestones 1–3 regressions | PASS | `python -m pytest -q` — **68 passed**. |
| Complete frontend tests | PASS | `npm test -- --run` — **9 passed**. |
| Frontend lint | PASS | `npm run lint` — **passed**. |
| Frontend production build | PASS | `npm run build` — **passed**. Vite reports a non-fatal bundle-size warning for a generated JS chunk over 500 kB. |
| Python dependency consistency | PASS | `python -m pip check` — no broken requirements. |
| Tenant isolation: conversations, memories, workflow runs, tool executions | PASS | Two OIDC test tenants cannot read one another's stored records; cross-tenant access returns not found. |
| Tenant-scoped approval | PASS | One tenant cannot approve another tenant's pending tool mutation or workflow. |
| Role/permission-scoped approval | NOT IMPLEMENTED | Approval identity is recorded and tenant boundary is enforced, but no OIDC role/scope policy distinguishes approvers from other members of the same tenant. |
| OIDC token verification | PASS (cryptographic/unit integration) | Signed JWT tests reject invalid signature, wrong issuer, wrong audience, missing tenant claim, and expiration. JWKS retrieval/rotation against a real identity provider remains NOT VERIFIED. |
| Mutation approval gate | PASS (tested API paths) | Enterprise-task create/update requests and chat-created tasks remain pending without approval; workflow task creation pauses for approval; rejection does not mutate; duplicate approvals are rejected. |
| Alternate API mutation bypass | PASS (tested paths) | Direct tool API and chat orchestration both use the same pending-approval gate; only the approval operation invokes the internal mutation path. |
| Fresh persistent SQLite migration | PASS | Persistent fresh database reaches Alembic head `0002_task_idempotency` and creates tenant/approval schema. |
| Existing populated Milestone 3 SQLite migration | PASS | Existing conversation and vector-memory records survive tenant migration and vector-table rebuild; memory remains retrievable. |
| PostgreSQL/pgvector migration and query | NOT VERIFIED | No `AGENT_DATABASE_URL`, `pg_isready`, or Docker server was available; SQLite evidence is not treated as PostgreSQL compatibility proof. |
| 90-day execution/conversation/knowledge settings | PASS (configuration only) | Runtime endpoint exposes 90-day defaults; [backend/.env.example](./backend/.env.example) lists approved values. Automated pruning/deletion is NOT IMPLEMENTED. |
| Daily backups retained 30 days | PASS (configuration only) | Defaults are exposed and documented. Backup scheduling, restore, and retention enforcement are NOT IMPLEMENTED. |
| Production configuration guardrails | PASS (configuration tests) | Production rejects disabled/mock auth, mock LLM, non-PostgreSQL database, missing explicit CORS/host allowlists, wildcard origins/hosts, missing OpenAI key, and non-HTTPS OIDC endpoints. No production deployment was run. |

#### Validation defects found and corrected

- Alembic's `fileConfig` had disabled existing application loggers, breaking expected error logging. Existing loggers are now preserved and the Alembic path-separator warning is corrected.
- Migrations previously ran after `metadata.create_all`; that order could fail against legacy tables missing newly declared tenant columns. Migrations now run first, followed by metadata creation. Fresh and populated SQLite tests pass.
- The Overview page assumed API response arrays and could crash when an endpoint returned an unexpected payload during startup. Shape guards and updated chat/dashboard tests prevent this failure.
- Direct enterprise-task mutations are now explicitly tested as pending until approval; earlier direct-mutation tests were updated to exercise the required approval flow.

#### Implemented but not fully verified / remaining blockers

- Workflow Automation, Decision Intelligence, Execution History, Monitoring & Analytics, and Settings pages/APIs are implemented, but did not receive a live browser walkthrough in this checkpoint.
- PostgreSQL/pgvector behavior, production OIDC discovery/JWKS rotation, external OpenAI/search/weather providers, OCI image execution, cloud deployment, backup/restore, and the 10-concurrent-run capacity target remain NOT VERIFIED.
- The configured 90-day and backup policies are not enforced by a cleanup or scheduled backup worker.
- Same-tenant approver roles/scopes are not enforced; tenant membership alone currently reaches approval endpoints. Add an explicit authorization policy before production use.
- There is no load/performance test or evidence of the 10-run concurrency target.

**Current implementation status:** P1 production-safety foundation is **PARTIAL**; P2 workflow/decision APIs and frontend surfaces are **IMPLEMENTED, UNIT/INTEGRATION TESTED, but not browser-verified**; P3 monitoring endpoints/pages are **IMPLEMENTED, not fully operationally verified**; OCI deployment and operational retention/backups remain **NOT IMPLEMENTED**. No cloud deployment is claimed.

### Milestone 4 final validation checkpoint — 2026-11-05

Validation only; no application features or security controls were changed. Milestones 1–3 history and the earlier focused checkpoint above are preserved.

#### IMPLEMENTED

- Tenant-scoped persistence and OIDC authentication/claim validation, with production configuration guardrails.
- Human-approval gate for tested enterprise-task mutations through direct tool, chat, and workflow paths. Approval endpoints are tenant-scoped.
- SQLite migration chain through `0002_task_idempotency`; workflow retry, idempotency conflict handling, pending-approval cancellation, interrupted-run marking on startup, explicit retry, and persisted decisions.
- Workflow execution/conversation/knowledge retention and backup settings exist as configuration; this is not enforcement.

#### TESTED

- Backend: `python -m pytest -q` — **68 passed, 0 failed, 0 skipped**. This includes the Milestones 1–3 regression coverage.
- Frontend tests: `npm test -- --run` — **9 passed, 0 failed**.
- Frontend lint: `npm run lint` — **passed**.
- Frontend production build: `npm run build` — **passed**; Vite emitted a non-fatal warning that a generated JavaScript chunk exceeds 500 kB.
- Tenant isolation: tests cover conversations, memories, workflow runs, tool executions, and cross-tenant approval attempts; cross-tenant reads/approval are denied.
- Authentication failures: tests cover missing bearer token and signed-token rejection for invalid signature, wrong issuer, wrong audience, missing tenant claim, and expiration. Production configuration rejects development/mock authentication and insecure settings.
- Mutation gate: direct tool, chat, workflow, approval, and rejection tests confirm automated task mutations do not execute before approval; rejection leaves the mutation unapplied.
- SQLite migration: fresh database migration and a populated Milestone 3 database migration passed. Existing conversation and vector-memory records were preserved and the memory remained retrievable.
- Local SQLite workflow API probes: transient failure followed by explicit retry completed; replaying the same idempotency key and payload returned the same run; reusing that key with a different payload returned **409**; an unapproved task workflow could be cancelled; a simulated running workflow was marked interrupted on app restart, completed after explicit retry, and its decision record persisted.
- Approval authorization gap was confirmed: the existing approval test uses an authenticated tenant member with only `sub` and `tenant_id` claims and that member can approve. Tenant isolation works, but this does not establish a designated approver.

#### NOT VERIFIED

- Live PostgreSQL/pgvector migration, query, and persistence behavior: no PostgreSQL test instance or `AGENT_DATABASE_URL` was available. SQLite tests are not PostgreSQL compatibility evidence.
- Real identity-provider JWKS retrieval/rotation, external OpenAI/search/weather integrations, and live browser walkthrough of the frontend.
- In-flight workflow cancellation under concurrent execution; the local cancellation probe covered a workflow awaiting approval only.
- Automatic workflow resumption after restart. Recovery marks running work interrupted; a user must explicitly retry.
- OCI image build and deployment: Docker was unavailable, so no image build was run. No deployment was performed.
- The target of 10 concurrent workflow runs and production load/performance characteristics.

#### NOT IMPLEMENTED

- Role/scope-based approver authorization. Any authenticated member of the same tenant can currently reach the approval operation; production approval authorization is a blocker.
- Enforcement/pruning for the configured 90-day execution, conversation, and knowledge retention periods.
- Backup, restore, scheduling, and backup-retention enforcement. The configuration values do not implement these procedures.
- OCI container/deployment configuration and verified cloud deployment.
- Automatic restart resume and proven cancellation of an actively executing workflow.

**Milestone 4 status: NOT COMPLETE.** Production-critical blockers include approver role authorization, enforced retention, backup/restore, live PostgreSQL/pgvector validation, OCI/deployment readiness, and verified concurrency capacity. The backend/frontend test suites and listed local SQLite/API checks passed; these results do not resolve the blockers above.

### Milestone 4 continued validation checkpoint — 2026-11-05

Validation only. No application behavior, security controls, or tests were changed. Historical Milestone 1–3 evidence and prior Milestone 4 checkpoints remain intact.

#### IMPLEMENTED

- Protected workflow routes require a bearer token when `auth_mode=oidc`; tenant-scoped workflow reads and approval operations are implemented.
- Enterprise task mutations in the tested direct-tool, chat, and workflow paths require an approval operation before the task is created or updated.
- Retry, idempotency key conflict handling, startup marking of interrupted runs, explicit retry, and persisted decision records are implemented and covered by the local probes below.
- The 90-day execution/conversation/knowledge values and 24-hour/30-day backup values are configuration fields surfaced through runtime settings; they do not enforce the policies.

#### TESTED

| Command (working directory) | Result | Exit |
|---|---|---:|
| `.\.venv\Scripts\python.exe -m pytest -q` (`backend`) | **68 passed, 0 failed, 0 skipped; 68 total** (`68 passed in 15.82s`) | 0 |
| `npm test -- --run` (`frontend`) | **9 passed, 0 failed; 1 test file passed** (`9 passed in 13.10s`) | 0 |
| `npm run lint` (`frontend`) | `eslint .` completed without reported errors | 0 |
| `npm run build` (`frontend`) | TypeScript project build and Vite production build passed. Generated JS chunk: 697.05 kB; Vite's >500 kB chunk warning is non-fatal. | 0 |
| `.\.venv\Scripts\python.exe -m pytest -q tests/test_workflows.py tests/test_tools.py tests/test_tenant_security.py` (`backend`) | **53 passed, 0 failed, 0 skipped** (`53 passed in 9.70s`); includes task approval gates, mutation coverage, tenant isolation, and OIDC cases. | 0 |

#### LIFECYCLE AND SECURITY PROBES

The isolated local SQLite TestClient probes were separate cases. Retry after a transient provider failure, same-key/same-payload replay, pending-workflow cancellation, restart marking as `interrupted` followed by explicit retry, decision persistence after application restart, unauthenticated OIDC workflow access, and cross-tenant read/approval denial all passed. A changed request using a previously-used idempotency key returned **409** on the corrected probe.

One initial idempotency probe was malformed: it used objective `"changed"`, shorter than the request schema's 8-character minimum, so validation returned **422** before idempotency logic ran. The harness incorrectly expected 409. This was a test-input error, not an application defect; rerunning with a schema-valid changed objective returned **409** and the expected conflict detail.

**Approver authorization failed.** A same-tenant OIDC principal with `roles: ["member"]` was expected by the probe to be denied with 403, but approval returned HTTP **200**. The workflow completed, `approved_by` was `ordinary-member`, and the response's `task_execution.task` showed task `Authorization test task` created. The response body was 11,405 characters. The complete failing Python traceback and unabridged HTTP response body were captured in local tool output `C:\Users\Nirmala\AppData\Local\Temp\1793893882752-copilot-tool-output-15020-1b0e5238-cb99-4160-b636-42e09a6d70db.txt`; its assertion was `expected 403; actual HTTP 200`. This is an application authorization gap, not a harness/environment failure. A token containing only tenant membership (or a `member` role) is sufficient; role/scope authorization is absent.

Unauthenticated OIDC access returned **401**. Tenant A reading or approving Tenant B's workflow returned **404**. Existing approval tests and the targeted 53-test run confirm task creation/update stays pending until the approval endpoint is invoked; rejected approval does not mutate. However, the approval endpoint does not distinguish an authorized approver from another authenticated member. In `auth_mode=disabled`, middleware assigns the synthetic `local-development` principal, so local-mode approval is not evidence of human identity or approver authorization.

#### NOT VERIFIED

- The configured 10-concurrent-run target: no load test or capacity evidence was run.
- In-flight workflow cancellation and automatic resume after restart: cancellation was verified only for an approval-pending run; startup marks a running run interrupted and requires explicit retry.
- Live PostgreSQL/pgvector migration, queries, and persistence.
- OCI image build and actual cloud deployment.
- Real external identity-provider JWKS retrieval/rotation or provider-backed external API behavior.

#### NOT IMPLEMENTED

- Same-tenant approver role/scope enforcement. This is a production security blocker.
- Active 90-day cleanup/pruning for workflow executions, conversations, and knowledge.
- Backup creation, scheduling, restoration, and backup-retention enforcement.
- OCI Dockerfile/Compose configuration. Repository search found no Dockerfile or Compose file.
- Automated restart resumption and proven cancellation while a workflow is actively executing.

#### BLOCKED BY ENVIRONMENT

- Live PostgreSQL/pgvector validation: `AGENT_DATABASE_URL` is unset, `pg_isready`, `psql`, and `postgres` are unavailable, and local TCP port 5432 did not accept a connection. PostgreSQL compatibility is therefore **NOT VERIFIED**, not inferred from SQLite.
- OCI image build: Docker is unavailable. Container build is **NOT VERIFIED**; missing container configuration remains **NOT IMPLEMENTED**.

**Milestone 4 status: NOT COMPLETE.** The regression suites pass, but the verified unauthorized same-tenant approval, absent retention enforcement and backup/restore, unavailable PostgreSQL/OCI validation, and untested concurrency target remain blockers. No deployment or production-readiness claim is made.

### Milestone 4 implementation and validation checkpoint — 2026-11-05

This checkpoint records the implementation performed after the earlier validation-only checkpoints. Those earlier results remain as historical evidence; the fixes below supersede their statements that approver roles, active retention, backup/restore, and container configuration were absent. This checkpoint does not claim a cloud deployment or production readiness.

#### IMPLEMENTED

- Server-side OIDC approver-role authorization now guards both workflow and direct-tool approval/rejection endpoints. The configured role defaults to the exact `approver` value in the configured roles claim. The frontend completes OIDC authorization-code/PKCE login, sends access tokens, and hides approval controls from non-approvers; backend authorization remains authoritative.
- Automated business-task mutations through chat, direct tool execution, and task workflows remain pending until an explicit approval decision. Rejected and unauthorized requests do not execute the mutation. Production settings reject disabled/mock authentication and insecure or incomplete OIDC/CORS/database configuration.
- Tenant-aware scheduled cleanup runs at startup and on the configured interval. Execution, conversation, and knowledge retention default to 90 days; dry-run, cutoff/count reporting, and runtime error status are exposed.
- SQLite online backups perform an integrity check; SQLite restore is restricted to a new destination. PostgreSQL backup uses `pg_dump` and archive-list verification. Backup scheduling, status reporting, rotation, and an operations CLI are implemented. PostgreSQL operations have not been live-tested.
- Workflow timeout (default 300 seconds), per-backend-process concurrency limit (default 10), active cancellation, retry, idempotency, interruption marking, and persisted decisions are implemented. Restart recovery still requires explicit retry; there is no cross-process/distributed concurrency limiter.
- OCI-compatible backend/frontend Dockerfiles and a Docker Compose baseline for PostgreSQL/pgvector are present. Required dashboard pages, runtime settings, approval status, and operations errors are connected to application APIs. README and operations/deployment documentation describe configuration and limitations.

#### TESTED

| Command or check | Result | Exit |
|---|---|---:|
| `.\.venv\Scripts\python.exe -m pytest -q` (`backend`) | **79 passed, 0 failed, 0 skipped; 79 total** (`79 passed in 18.91s`) | 0 |
| `npm test -- --run` (`frontend`) | **12 passed, 0 failed; 2 test files passed** (`12 passed in 10.46s`) | 0 |
| `npm run lint` (`frontend`) | ESLint completed with no reported errors | 0 |
| `npm run build` (`frontend`) | TypeScript project build and Vite production build passed. Output JS bundle: **770.03 kB**; Vite's >500 kB chunk warning is non-fatal. | 0 |
| `.\.venv\Scripts\python.exe -m pip check` (`backend`) | No broken requirements found | 0 |
| SQLite migration tests | Fresh persistent SQLite migration and populated Milestone 3 SQLite migration passed; existing conversation and vector-memory data remained available. | 0 (within full suite) |
| OIDC/tenant and approval tests | Invalid signature, issuer, audience, tenant claim, and expiry are rejected. Unauthenticated protected calls are denied; cross-tenant workflow access/approval is denied. Same-tenant `member` approval attempts through workflow and tool routes are denied; an `approver` can approve both workflow and direct-tool task mutations. | 0 (within full suite) |
| Mutation-gate tests | Workflow, chat, and direct-tool mutations remain pending before approval; authorized approval executes them and rejection/unauthorized approval does not. | 0 (within full suite) |
| Retention and backup tests | 90-day cutoff, boundary/recent records, tenant scoping, cascading cleanup, dry-run, SQLite backup integrity, restore-to-new-path, refusal to overwrite, rotation, and backup discovery after service recreation passed. | 0 (within full suite) |
| Workflow controls | Controlled concurrent requests respected a configured per-process cap of 2; timeout persisted a failed run; active cancellation stopped the in-process graph and marked its running step cancelled. | 0 (within full suite) |
| Compose YAML syntax | `docker-compose.yml` parsed as YAML and contained `postgres`, `backend`, and `frontend` services. This is not a Docker Compose schema check or image build. | 0 |

During test development, two initial focused probes used invalid harness inputs (a fractional value for an integer timeout and a missing `Bearer` scheme). Those probes failed validation/authentication as expected; the test inputs were corrected, and the final full backend suite above passed. No security checks or assertions were weakened.

#### NOT VERIFIED

- Live PostgreSQL/pgvector migrations, queries, backup/restore, and runtime behavior. The local automated migration evidence is SQLite-only.
- OCI image builds and container runtime/health checks. Compose YAML syntax alone does not establish a valid image build.
- Real OIDC provider discovery/JWKS retrieval/rotation, browser login against an identity provider, and real provider role mapping.
- Cloud deployment, TLS, managed secrets, production backup recovery, and deployment rollback.
- The target capacity of 10 simultaneous workflow runs. The per-process limit is configurable and its enforcement was tested with a controlled limit of 2; no load or capacity test was run at 10.
- Frontend browser/E2E validation after the OIDC and operational UI changes. Frontend component/service tests and production build passed.
- Live OpenAI, web search, and weather provider calls; credentials were not supplied.
- Retry/idempotency/restart/decision lifecycle probes were recorded in the earlier 2026-11-05 validation checkpoints; they were not separately re-executed in this implementation checkpoint.

#### NOT IMPLEMENTED

- Distributed concurrency limiting across multiple workers or replicas.
- Automatic resumption of interrupted workflows after process restart; explicit retry is required.
- Durable, cross-process monitoring/metrics storage. Request timing samples are bounded and process-local.
- A production deployment and a verified live PostgreSQL/pgvector backup-restore drill.
- A browser-driven end-to-end test suite.

#### BLOCKED BY ENVIRONMENT

- Docker and `docker-compose` commands were not found. `docker-compose.yml` YAML parsed, but Compose validation, OCI image build, and container execution are **NOT VERIFIED**.
- `psql`, `pg_isready`, `pg_dump`, and `pg_restore` were not found; local TCP port 5432 was not accepting connections. PostgreSQL/pgvector migration and operational validation are **NOT VERIFIED**.
- No live OIDC identity provider, external API credentials, or cloud account was used.

**Milestone 4 status: NOT COMPLETE.** Local implementation and regression tests pass, including role-authorized approval, tenant isolation, mutation gates, retention, SQLite backup/restore, timeout, and active cancellation. Production-critical external checks remain: live PostgreSQL/pgvector, Docker build/runtime, real OIDC, 10-run load capacity, browser E2E, and an actual deployment. Do not treat SQLite tests or YAML parsing as proof of PostgreSQL or OCI compatibility.

### Milestone 4 implementation follow-up — 2026-11-05

This follow-up preserves all prior checkpoints and records the latest approval-inbox, Settings contract, and scheduler-lifecycle work. The previous Milestone 4 status remains **NOT COMPLETE**.

#### IMPLEMENTED

- Added a unified Approval Inbox for pending workflow task mutations and tool executions. It loads persisted workflow/tool rows from the existing APIs and calls the existing workflow/tool approval endpoints for approve/reject decisions. Non-approvers can view pending items but are not shown decision controls; server-side OIDC role enforcement remains authoritative.
- Settings now has component coverage for live API-provided retention, backup, concurrency, timeout, and error state; no operational values are hardcoded. Frontend `RuntimeSettings` and `OperationsStatus` types include the current backend fields, including retention cutoffs and backup status.
- Periodic operation shutdown now waits for an in-flight thread-backed database operation before disposing the database engine. A lifecycle test confirms shutdown waits and that only one scheduled operation starts.
- Read the current backend `.env.example`, frontend `.env.example`, `chat.ts`, `api.ts`, and `SettingsPage.tsx` before editing. The backend environment example includes OIDC role, retention, backup, and workflow-control settings. Current Compose environment example and YAML configure PostgreSQL/pgvector, persistent database/backup volumes, health checks, and required runtime values.
- PostgreSQL backup creation and archive-list verification are implemented using `pg_dump`/`pg_restore --list`. PostgreSQL restoration is documented as an operator-run `pg_restore` procedure; an automated restore service is not implemented.

#### TESTED

| Command/check | Result | Exit |
|---|---|---:|
| `.\.venv\Scripts\python.exe -m pytest -q` (`backend`) | **80 passed, 0 failed, 0 skipped; 80 total** (`80 passed in 26.11s`) | 0 |
| `.\.venv\Scripts\python.exe -m pytest -q tests/test_tenant_security.py tests/test_workflows.py` (`backend`) | **21 passed, 0 failed, 0 skipped** (`21 passed in 10.44s`) | 0 |
| `.\.venv\Scripts\python.exe -m pytest -q tests/test_operations.py tests/test_migrations.py` (`backend`) | **7 passed, 0 failed, 0 skipped** (`7 passed in 8.03s`) | 0 |
| `npm test -- --run` (`frontend`) | **15 passed, 0 failed; 4 test files passed** (`15 passed in 10.78s`, final run after responsive inbox styling) | 0 |
| `npm run lint` (`frontend`) | ESLint completed without reported errors | 0 |
| `npm run build` (`frontend`) | TypeScript project build and Vite production build passed; output JS bundle **774.16 kB**. Vite emitted a non-fatal >500 kB chunk warning. The reported frontend build failure could not be reproduced in the current checkout; no build error was emitted by this run. | 0 |
| `.\.venv\Scripts\python.exe -m pip check` (`backend`) | No broken requirements found | 0 |
| Compose YAML parse | YAML parsed and defines `postgres`, `backend`, and `frontend` services. Not a Docker schema check or image build. | 0 |

Security coverage includes unauthorized/missing-token behavior, invalid OIDC signature/issuer/audience/tenant/expiry, tenant isolation, cross-tenant approval denial, ordinary-member HTTP 403 for both approval routes, authorized approver execution for both routes, and rejected/unauthorized mutation gates. SQLite tests cover fresh and populated migrations, 90-day cutoff and boundary behavior, dry-run, expired-record cleanup, tenant safety, preservation of recent records, SQLite backup integrity, restore to a new path, overwrite refusal, rotation, backup discovery after service recreation, and scheduler shutdown behavior.

Frontend tests exercise workflow/tool approval inbox API calls, decision outcomes, hiding controls for a non-approver, and Settings values from backend-shaped API responses.

#### FOLLOW-UP FILES EDITED

- Updated: `backend/app/main.py`, `backend/tests/test_operations.py`, `frontend/src/App.tsx`, `frontend/src/components/Sidebar.tsx`, `frontend/src/types/chat.ts`, `README.md`, and this progress file.
- Added: `frontend/src/pages/ApprovalInboxPage.tsx`, `frontend/src/pages/ApprovalInboxPage.test.tsx`, and `frontend/src/pages/SettingsPage.test.tsx`.
- Inspected but did not need to modify in this follow-up: `backend/.env.example`, `frontend/.env.example`, `frontend/src/services/api.ts`, and `frontend/src/pages/SettingsPage.tsx`.

#### NOT VERIFIED

- Live PostgreSQL/pgvector migration, query, backup, or restore.
- PostgreSQL restore execution: only the documented `pg_restore` procedure exists; no PostgreSQL instance or client tool was available.
- Docker Compose schema validation, OCI image build, container startup, and container health checks.
- Actual browser login with an identity provider, provider JWKS rotation, cloud deployment, or real OpenAI/search/weather calls.
- The target of 10 concurrent workflow runs: the cap is per process and has not been capacity/load-tested at 10.
- Full browser-driven E2E verification of the new inbox and Settings page.

#### BLOCKED BY ENVIRONMENT / VALIDATION LIMITATION

- `docker`, `docker-compose`, `psql`, `pg_isready`, `pg_dump`, and `pg_restore` were unavailable; local TCP port 5432 refused connection. OCI and live PostgreSQL/pgvector checks remain **NOT VERIFIED**.
- The requested `git diff` could not be obtained: the workspace has no `.git` directory and the `git` executable is not installed or on PATH. The follow-up file list above is based on this pass's applied edits, not a complete Git-based inventory of earlier pre-existing modifications.
- The user-reported previous frontend exit-code-2 error output was not present in the workspace/session output available for this pass. The current complete `npm run build` output was captured and exits 0; therefore the historical failure's exact cause cannot be established from this run.

**Milestone 4 status: NOT COMPLETE.** Local regression/security/operations checks pass. Live PostgreSQL/pgvector, OCI build/runtime, real OIDC, load capacity, browser E2E, and deployment remain unresolved; these are not inferred from SQLite or YAML-only checks.

### Milestone 4 final infrastructure and lifecycle follow-up — 2026-11-05

This checkpoint supersedes test counts in the immediately previous follow-up and preserves all historical M1–M3 and M4 evidence above. It records the PostgreSQL restore CLI, PostgreSQL DDL mapping check, configured OIDC-claim test, ten-request workflow test, retry/idempotency/restart tests, and final validation. Milestone 4 remains **NOT COMPLETE**.

#### IMPLEMENTED

- Added automated PostgreSQL restore support to `BackupService` operations and `restore-postgresql` CLI. It validates the custom archive with `pg_restore --list`, uses `PG*` environment variables rather than putting the database URL/password in process arguments, bounds target connection and subprocess timeouts, creates the pgvector extension, refuses a target containing user tables/views in non-system schemas, and invokes `pg_restore --no-owner --exit-on-error`. It requires an operator-provisioned empty database and does not create/drop databases.
- Added `AGENT_RESTORE_DATABASE_URL` as a secret configuration field for the CLI and wired it as an optional Compose environment setting; it is not included in the settings API response. The backend and Compose environment examples document the optional target setting.
- Added mocked unit coverage for PostgreSQL backup command/archive verification, PostgreSQL restore/archive/empty-target safeguards, URL secret handling, and CLI wiring. This validates behavior and command construction, not a live PostgreSQL server or actual `pg_dump`/`pg_restore` execution.
- Added PostgreSQL dialect DDL verification that the long-term memory embedding compiles to `VECTOR(384)` and retains the required `tenant_id` column. Existing SQLite migrations and data-preservation tests remain in place.
- Added a controlled test submitting ten concurrent workflow requests with the configured per-process cap set to 10. Added explicit retry/idempotency-conflict and restart-interruption/decision-persistence tests. A restart marks running work interrupted; this test retries it explicitly rather than claiming automatic recovery.
- Updated README, deployment/operations instructions, and Compose restore-target documentation. Existing backend/frontend Dockerfiles and Compose service topology were inspected; their PostgreSQL/pgvector image, persistent database/backup volumes, migration-on-startup, and health-check configuration were retained.
- Follow-up files changed: `backend/app/operations/backup.py`, `backend/app/operations/cli.py`, `backend/app/core/config.py`, `backend/.env.example`, `backend/tests/test_operations.py`, `backend/tests/test_migrations.py`, `backend/tests/test_workflows.py`, `backend/tests/test_tenant_security.py`, `docker-compose.yml`, `.env.compose.example`, `README.md`, `docs/DEPLOYMENT.md`, `docs/OPERATIONS.md`, and this progress file. Existing Dockerfiles and `frontend/nginx.conf` were inspected and not changed in this follow-up.

#### TESTED

| Command/check | Result | Exit |
|---|---|---:|
| `.\.venv\Scripts\python.exe -m pytest -q` (`backend`) | **89 passed, 0 failed, 0 skipped; 89 total** (`89 passed in 19.46s`) | 0 |
| `.\.venv\Scripts\python.exe -m pytest -q tests/test_migrations.py` | **3 passed**; includes fresh/populated SQLite migrations and PostgreSQL dialect/vector DDL compilation | 0 |
| `.\.venv\Scripts\python.exe -m pytest -q tests/test_tenant_security.py` | **14 passed**; OIDC validation, configurable claim names, tenant isolation, member/approver roles, and approval boundaries | 0 |
| `.\.venv\Scripts\python.exe -m pytest -q tests/test_operations.py` | **10 passed**; 90-day retention, tenant safety, dry-run, SQLite backup/restore, mocked PostgreSQL backup/restore/CLI, and scheduler shutdown | 0 |
| `.\.venv\Scripts\python.exe -m pytest -q tests/test_workflows.py` | **10 passed**; approval/rejection gates, retry/idempotency, cancellation, restart recovery, decisions, timeout, and concurrent workflow execution | 0 |
| `.\.venv\Scripts\python.exe -m pytest -q tests/test_workflows.py -k ten_concurrent` | **1 passed, 9 deselected** | 0 |
| `npm test -- --run` (`frontend`) | **15 passed, 0 failed; 4 test files** (`15 passed in 12.14s`) | 0 |
| `npm run lint` (`frontend`) | ESLint completed without reported errors | 0 |
| `npm run build` (`frontend`) | TypeScript and Vite production build passed; JS bundle **774.16 kB**, with non-fatal >500 kB chunk warning | 0 |
| `.\.venv\Scripts\python.exe -m pip check` | No broken requirements found | 0 |
| `.\.venv\Scripts\python.exe -m app.operations.cli --help` | Help lists `restore-postgresql` alongside backup, retention, and SQLite restore | 0 |
| Compose YAML/topology check | YAML parsed; postgres/backend/frontend services, postgres/backend Compose health checks, frontend image health check, and both persistent volumes found | 0 |

Focused suite counts overlap with the full backend suite and must not be added to its total.

During test development, a retry test initially assumed one provider call was sufficient to fail a workflow; the workflow agent correctly retries provider errors once internally. The test provider was adjusted to fail both internal attempts before succeeding on explicit retry. One restore test initially asserted outdated error wording, and one YAML check incorrectly expected the frontend image health check to be declared in Compose rather than its Dockerfile. These were test/assertion mismatches; the final focused and full test suites and corrected configuration check passed. No application security control was weakened.

#### NOT VERIFIED

- Actual PostgreSQL/pgvector migration, tenant-isolation query behavior, vector insert/retrieval, backup, or restore. PostgreSQL DDL compilation and mocked command tests are not live compatibility evidence.
- Docker/Compose schema validation by Docker, OCI image build, container startup, and container runtime health checks.
- Actual 10-run load/performance capacity: the ten-request concurrency test is a controlled functional test with a mock provider and SQLite, not a load benchmark or production-capacity proof.
- Browser E2E for OIDC, the Approval Inbox, and operational Settings; live OIDC provider/JWKS behavior; actual cloud deployment.
- External OpenAI, search, and weather provider calls.

#### BLOCKED BY ENVIRONMENT

- `docker`, `docker-compose`, `psql`, `pg_isready`, `pg_dump`, and `pg_restore` are unavailable; local TCP port 5432 refuses connections. Therefore OCI build/runtime and live PostgreSQL/pgvector validation were **NOT VERIFIED**.
- PostgreSQL restore unit tests mock the client and SQLAlchemy target connection. Live restore and failure recovery against a real PostgreSQL service remain unverified.

**Milestone 4 status: NOT COMPLETE.** Local test evidence is complete for the available environment. Production-critical infrastructure evidence remains missing for live PostgreSQL/pgvector, Docker/OCI, real OIDC, production load, browser E2E, and deployment. The ten-run functional test must not be presented as a capacity result.

### Milestone 4 local demonstration checkpoint — 2026-11-06

This checkpoint records a Docker-free demonstration pass against the existing
SQLite application. Previous Milestone 1–3 and Milestone 4 evidence is preserved.
Milestone 4 remains **NOT COMPLETE**.

#### IMPLEMENTED

- Added a secret-free, exact PowerShell local-run and demonstration guide to
  `README.md`, including the two development servers, local URLs, explicit
  `AGENT_LLM_PROVIDER=mock` and separate
  `AGENT_DATABASE_URL=sqlite:///./data/internship_demo.db` settings,
  demonstration steps, and provider limitations. Existing backend and
  frontend `.env.example` files remain secret-free sample configuration.
- Workflow run-list responses now include persisted agent steps, so a workflow
  selected from history retains its agent-by-agent detail after a page reload.
- Added a **Refresh dashboard** control to reload persisted overview metrics
  after a workflow has been created.

#### TESTED

| Command/check | Result | Exit |
|---|---|---:|
| `.\.venv\Scripts\python.exe -m pytest -q` (`backend`) | **89 passed, 0 failed, 0 skipped; 89 total** (`89 passed in 25.16s`) | 0 |
| `npm test -- --run` (`frontend`) | **16 passed, 0 failed; 4 test files passed** (`16 passed in 12.82s`) | 0 |
| `npm run lint` (`frontend`) | ESLint completed without reported errors | 0 |
| `npm run build` (`frontend`) | TypeScript project build and Vite production build passed. JS bundle **774.37 kB**; the >500 kB chunk warning is non-fatal. | 0 |
| `.\.venv\Scripts\python.exe -m pytest -q tests/test_workflows.py` (`backend`) | **10 passed**; includes persisted history step data, workflow execution, approval/rejection, retry, cancellation, recovery, decision persistence, timeout, and controlled concurrency coverage. | 0 |
| `.\.venv\Scripts\python.exe -m pytest -q tests/test_tenant_security.py` (`backend`) | **14 passed**; tenant isolation, OIDC claim failures, approver/member role restrictions, and approval boundaries. | 0 |
| Restarted local backend against `backend/data/internship_demo.db`; `GET /api/health`, `/api/health/ready`, workflow, conversation, and knowledge APIs | Initial post-restart state: health `ok`, provider `mock`, **4 agents**, readiness `ready`, database `sqlite`; **3 workflow runs**, **1 conversation**, **1 saved memory** survived restart. Workflow history returned **5, 4, and 5 persisted steps**. Later browser checks created additional records; final API state is recorded below. | 0 |
| Local browser: Overview, Chat, Tools, Agent Management, Collaboration, Memory, Workflows, Approval Inbox, Decisions, Execution History, Monitoring, Settings | Fresh browser navigation loaded all **12/12** pages and their expected headings. Overview refresh displayed **6** workflow runs, **3** successful, **0** failed, and **4** active agents. | Pass |
| Local browser: Chat and Calculator tool | Chat `Calculate 42 * 18` returned tool result **756** and showed four-agent coordination. Tool Integration discovered **5** tools; direct Calculator invocation returned **756** and created a success history row. | Pass |
| Local browser/API: task workflow approval | Browser submitted `Verified approved demonstration task`; all four agent steps completed and the run awaited approval. The inbox displayed that exact task title. Approving cleared the inbox; persisted run/decision status was **completed/executed**, `approved_by=local-development`, with **5** workflow steps. | Pass |
| Local browser/API: task workflow rejection | Browser submitted `Title visibility repro task`; the inbox displayed that exact title before rejection. Rejecting cleared the inbox; persisted run/decision status was **rejected**, with **4** completed agent steps and no approved actor. | Pass |
| Local browser/API: persistence, dashboard, Settings | After browser reload, the conversation title and saved execution summary remained visible; the conversation row count for that title remained **4** across two reloads. Overview refreshed live API counts. Settings displayed `development`, `sqlite`, `mock`, disabled local auth, and 90-day retention. | Pass |
| Final demo API state | **6 workflow runs**, **2 conversations**, and **2 knowledge records**. The approved demonstration run persisted as `completed` with decision `executed`; rejection persisted as `rejected` with decision `rejected`. | Pass |

The browser used `auth_mode=disabled` and the synthetic local-development actor.
This demonstrates the approval UI flow only; it is not evidence of live OIDC
identity or approver-role enforcement. Role and tenant boundaries remain covered
by automated tests, not by this local browser session.

#### NOT VERIFIED

- Live PostgreSQL/pgvector migrations, vector persistence, backup, or restore.
- Docker/OCI image build, container startup, cloud deployment, or deployment
  health checks.
- Real OIDC provider login/JWKS behavior and tenant/approver role enforcement
  against a live identity provider.
- External OpenAI, web search, or weather calls. The mock provider was used;
  search/weather credentials were not configured.
- The earlier workflow browser attempt checked the rejection title before the
  inbox fetch completed and observed it as not yet visible. A separate
  wait-for-data reproduction then confirmed the correct title was rendered
  before rejection, and API records confirmed the final rejected status.
- No backup was created or restored during this demo process; the operations
  status reported no successful backup. SQLite backup/restore test evidence is
  retained in the preceding Milestone 4 checkpoint.
- A production load test or capacity proof for ten simultaneous workflow runs.
- Browser-driven retry, active cancellation, and process-recovery scenarios;
  these lifecycle paths are covered by backend tests, not this UI demonstration.

#### BLOCKED BY ENVIRONMENT

- Docker Desktop and PostgreSQL are unavailable in this Windows environment.
  OCI image build and live PostgreSQL/pgvector verification remain blocked.

**Milestone 4 status: NOT COMPLETE.** The app starts locally without Docker and
the end-to-end mock/SQLite demonstration succeeded. Production infrastructure,
live identity-provider, external-provider, and capacity checks remain open.
