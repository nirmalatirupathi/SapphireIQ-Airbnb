from alembic import op
import sqlalchemy as sa

revision = "0001_tenant_scope"
down_revision = None
branch_labels = None
depends_on = None

TENANT_TABLES = (
    "conversations",
    "conversation_turns",
    "agent_workflows",
    "agent_activity",
    "long_term_memories",
    "business_tasks",
    "tool_executions",
    "automation_runs",
    "workflow_steps",
    "workflow_approvals",
    "decisions",
)


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    for table_name in TENANT_TABLES:
        if not inspector.has_table(table_name):
            continue
        columns = {column["name"] for column in inspector.get_columns(table_name)}
        if "tenant_id" not in columns:
            op.add_column(
                table_name,
                sa.Column(
                    "tenant_id",
                    sa.String(length=128),
                    nullable=False,
                    server_default="local",
                ),
            )
        if table_name == "business_tasks" and "idempotency_key" not in columns:
            op.add_column(
                table_name,
                sa.Column("idempotency_key", sa.String(length=128), nullable=True),
            )
        index_name = f"ix_{table_name}_tenant_id"
        indexes = {index["name"] for index in inspector.get_indexes(table_name)}
        if index_name not in indexes:
            op.create_index(index_name, table_name, ["tenant_id"], unique=False)
    if inspector.has_table("business_tasks"):
        indexes = {index["name"] for index in inspector.get_indexes("business_tasks")}
        if "uq_business_tasks_idempotency_key" not in indexes:
            op.create_index(
                "uq_business_tasks_idempotency_key",
                "business_tasks",
                ["tenant_id", "idempotency_key"],
                unique=True,
            )


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if inspector.has_table("business_tasks"):
        indexes = {index["name"] for index in inspector.get_indexes("business_tasks")}
        if "uq_business_tasks_idempotency_key" in indexes:
            op.drop_index("uq_business_tasks_idempotency_key", table_name="business_tasks")
    inspector = sa.inspect(op.get_bind())
    for table_name in reversed(TENANT_TABLES):
        if not inspector.has_table(table_name):
            continue
        index_name = f"ix_{table_name}_tenant_id"
        indexes = {index["name"] for index in inspector.get_indexes(table_name)}
        if index_name in indexes:
            op.drop_index(index_name, table_name=table_name)
        columns = {column["name"] for column in inspector.get_columns(table_name)}
        if "tenant_id" in columns:
            op.drop_column(table_name, "tenant_id")
    inspector = sa.inspect(op.get_bind())
    if inspector.has_table("business_tasks"):
        columns = {column["name"] for column in inspector.get_columns("business_tasks")}
        if "idempotency_key" in columns:
            op.drop_column("business_tasks", "idempotency_key")
