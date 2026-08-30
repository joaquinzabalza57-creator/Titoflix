"""Baseline the current schema and add V2 identity state."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "20260819_01"
down_revision = None
branch_labels = None
depends_on = None

def upgrade():
    from src.db.connection import Base
    import src.db.models  # noqa
    Base.metadata.create_all(bind=op.get_bind())
    columns = {c["name"] for c in inspect(op.get_bind()).get_columns("cuentas")}
    if "role" not in columns: op.add_column("cuentas", sa.Column("role", sa.String(), nullable=False, server_default="user"))
    if "email_verified" not in columns: op.add_column("cuentas", sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.true()))
    if "updated_at" not in columns: op.add_column("cuentas", sa.Column("updated_at", sa.DateTime(), nullable=True))
    # El UPDATE asume que existe la columna `is_admin` (escenario pre-V2
    # con restore de database.sql). En una corrida limpia, Base.metadata
    # crea la tabla desde el modelo actual que ya no tiene `is_admin`,
    # asi que el UPDATE seria un error. Se hace defensivo.
    if "is_admin" in columns:
        op.execute("UPDATE cuentas SET role = CASE WHEN is_admin THEN 'admin' ELSE 'user' END")

def downgrade(): pass
