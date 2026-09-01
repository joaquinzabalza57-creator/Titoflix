"""Tabla audit_log para acciones administrativas (Plan V4 Fase D.10).

Plan V3 pedia auditar las acciones sensibles del panel admin (crear/
borrar cuenta, cambiar role, eliminar contenido, reintentar job) pero
el codigo no implementaba nada. Esta migracion agrega la tabla
`audit_log` con FK opcional a cuentas (SET NULL al borrar la cuenta
para no perder el historial), columna JSONB para metadata libre y dos
indices: por cuenta y por fecha.

La migracion es idempotente: si la tabla ya existe (Base.metadata.
create_all la creo antes de que arranque Alembic), sale sin hacer nada.
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20260831_01"
down_revision = "20260830_01"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("audit_log"):
        return

    op.create_table(
        "audit_log",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "cuenta_id",
            sa.Integer(),
            sa.ForeignKey("cuentas.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("target_type", sa.String(length=64), nullable=False),
        sa.Column("target_id", sa.String(length=64), nullable=True),
        sa.Column("metadata", postgresql.JSONB(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_audit_log_cuenta_id", "audit_log", ["cuenta_id"])
    op.create_index("ix_audit_log_created_at", "audit_log", ["created_at"])


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("audit_log"):
        return
    op.drop_index("ix_audit_log_created_at", table_name="audit_log")
    op.drop_index("ix_audit_log_cuenta_id", table_name="audit_log")
    op.drop_table("audit_log")