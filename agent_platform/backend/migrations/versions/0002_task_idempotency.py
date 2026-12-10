from alembic import op
import sqlalchemy as sa

revision = "0002_task_idempotency"
down_revision = "0001_tenant_scope"
branch_labels = None
depends_on = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if inspector.has_table("tool_executions"):
        columns = {column["name"] for column in inspector.get_columns("tool_executions")}
        if "approved_by" not in columns:
            op.add_column(
                "tool_executions",
                sa.Column("approved_by", sa.String(length=256), nullable=True),
            )
        columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("tool_executions")}
        if "approved_at" not in columns:
            op.add_column(
                "tool_executions",
                sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
            )
    if not inspector.has_table("business_tasks"):
        return
    columns = {column["name"] for column in inspector.get_columns("business_tasks")}
    if "idempotency_key" not in columns:
        op.add_column(
            "business_tasks",
            sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        )
    indexes = {index["name"] for index in sa.inspect(op.get_bind()).get_indexes("business_tasks")}
    if "uq_business_tasks_idempotency_key" not in indexes:
        op.create_index(
            "uq_business_tasks_idempotency_key",
            "business_tasks",
            ["tenant_id", "idempotency_key"],
            unique=True,
        )


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if inspector.has_table("tool_executions"):
        columns = {column["name"] for column in inspector.get_columns("tool_executions")}
        if "approved_at" in columns:
            op.drop_column("tool_executions", "approved_at")
        if "approved_by" in columns:
            op.drop_column("tool_executions", "approved_by")
    if not inspector.has_table("business_tasks"):
        return
    indexes = {index["name"] for index in inspector.get_indexes("business_tasks")}
    if "uq_business_tasks_idempotency_key" in indexes:
        op.drop_index("uq_business_tasks_idempotency_key", table_name="business_tasks")
    columns = {column["name"] for column in inspector.get_columns("business_tasks")}
    if "idempotency_key" in columns:
        op.drop_column("business_tasks", "idempotency_key")
