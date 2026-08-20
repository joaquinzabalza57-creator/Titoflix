"""Add hls_storage_key columns for the HLS package (Fase C)."""
from alembic import op
import sqlalchemy as sa

revision = "20260820_02"
down_revision = "20260820_01"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("contenidos", sa.Column("hls_storage_key", sa.String(), nullable=True))
    op.add_column("episodios", sa.Column("hls_storage_key", sa.String(), nullable=True))


def downgrade():
    op.drop_column("episodios", "hls_storage_key")
    op.drop_column("contenidos", "hls_storage_key")