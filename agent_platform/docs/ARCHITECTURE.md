# Architecture

## Components

```mermaid
flowchart LR
  Browser[React + TypeScript SPA] -->|OIDC authorization code + PKCE| IdP[OIDC provider]
  Browser -->|Bearer access token| API[FastAPI]
  API --> Auth[JWT/JWKS validation and tenant context]
  API --> Graph[LangGraph workflow service]
  Graph --> Planning[Planning Agent]
  Planning --> Research[Research Agent]
  Research --> Tools[Validated tool registry]
  Research --> Analysis[Analysis Agent]
  Analysis --> Decision[Decision Agent]
  Decision --> Approval[Role-authorized approval gate]
  Approval --> Database[(SQLAlchemy database)]
  Graph --> Database
  API --> Memory[Conversation and knowledge memory]
  Memory --> Database
  Database --> SQLite[SQLite + sqlite-vec, local]
  Database --> Postgres[PostgreSQL + pgvector, production]
```

The browser is a public OIDC client; it has no client secret. The frontend uses
the authorization-code flow with PKCE and keeps the OIDC client state in
`sessionStorage`. API calls attach the access token. The backend independently
validates its signature, issuer, audience, expiry, subject, and tenant claim.
The configured role claim and role name are enforced by the backend on both
workflow and tool approval endpoints. The UI hides approval controls when the
token lacks that role, but the server is the authorization authority.

## Agent interaction

```mermaid
sequenceDiagram
  participant U as User
  participant P as Planning Agent
  participant R as Research Agent
  participant T as Tool Registry
  participant A as Analysis Agent
  participant D as Decision Agent
  U->>P: Objective and shared context
  P->>R: Plan and handoff
  R->>T: Validated tool request when useful
  T-->>R: Structured result or explicit failure
  R->>A: Research findings and evidence
  A->>D: Insights, risks, alternatives
  D-->>U: Recommendation, rationale, confidence and limitations
```

The chat graph records agent activity and conversation turns. Workflow runs
persist a definition snapshot, agent steps, final recommendation, approval
history, and result. SQLite uses `sqlite-vec`; PostgreSQL uses pgvector. Local
embeddings are deterministic lexical hash vectors, not pretrained semantic
embeddings.

## Workflow lifecycle

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running
  running --> completed
  running --> failed
  running --> awaiting_approval: proposed business mutation
  awaiting_approval --> executing: authorized approver
  awaiting_approval --> rejected: authorized rejection
  awaiting_approval --> cancelled: user cancellation
  executing --> completed
  executing --> failed
  failed --> queued: explicit retry
  running --> interrupted: process restart recovery
  interrupted --> queued: explicit retry
```

Only the designated OIDC approver role can resolve approvals in OIDC mode.
Cross-tenant lookups remain tenant-filtered. Local development uses a synthetic
principal only when `AGENT_AUTH_MODE=disabled`; production configuration
rejects that mode. Startup marks interrupted runs for review; it does not
silently resume a possibly non-idempotent workflow.

## Persistence

Alembic owns schema upgrades. SQLite is the local default, with foreign-key
enforcement and sqlite-vec. Production uses PostgreSQL and creates the `vector`
extension during application initialization. All application records that
contain tenant data use tenant-scoped queries and writes. The approved
production database and live pgvector behavior still require environment-level
validation before deployment.

### Main records

| Domain | Tables / records |
|---|---|
| Conversation | `conversations`, `conversation_turns` |
| Agent activity | `agent_workflows`, `agent_activity` |
| Long-term memory | `long_term_memories`, SQLite virtual `long_term_vectors` or PostgreSQL vector column |
| Tools | `business_tasks`, `tool_executions` |
| Durable workflows | `automation_runs`, `workflow_steps`, `workflow_approvals`, `decisions` |

Tenant identity is derived only from verified OIDC claims in OIDC mode, never
from request payload fields. Foreign-key cascades keep expired workflow step,
approval, decision, conversation-turn, and agent-activity records consistent.
