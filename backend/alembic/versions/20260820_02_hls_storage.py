"""Add hls_storage_key columns for the HLS package (Fase C)."""
from alembic import op
import sqlalchemy as sa

revision = "20260820_02"
down_revision = "20260820_01"
branch_labels = None
depends_on = None


def upgrade():
    # Idempotente: si la migracion previa (20260819_01) ya ejecuto
    # Base.metadata.create_all, las columnas de los modelos actuales
    # (incluida hls_storage_key) ya estan en la tabla. Solo agregar
    # si faltan.
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for table in ("contenidos", "episodios"):
        if not inspector.has_table(table):
            continue
        cols = {c["name"] for c in inspector.get_columns(table)}
        if "hls_storage_key" not in cols:
            op.add_column(table, sa.Column("hls_storage_key", sa.String(), nullable=True))


def downgrade():
    op.drop_column("episodios", "hls_storage_key")
    op.drop_column("contenidos", "hls_storage_key")