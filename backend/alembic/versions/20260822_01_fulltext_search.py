"""Add full-text search vector and GIN index to contenidos."""
from alembic import op
import sqlalchemy as sa

revision = "20260822_01"
down_revision = "20260820_02"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        ALTER TABLE contenidos
        ADD COLUMN search_vector tsvector
        GENERATED ALWAYS AS (
            setweight(to_tsvector('simple', coalesce(titulo, '')), 'A') ||
            setweight(to_tsvector('simple', coalesce(descripcion, '')), 'B')
        ) STORED
    """)
    op.execute("""
        CREATE INDEX ix_contenidos_search
        ON contenidos USING GIN (search_vector)
    """)


def downgrade():
    op.drop_index("ix_contenidos_search", table_name="contenidos")
    op.drop_column("contenidos", "search_vector")
