"""Add full-text search vector and GIN index to contenidos."""
from alembic import op
import sqlalchemy as sa

revision = "20260822_01"
down_revision = "20260820_02"
branch_labels = None
depends_on = None


def upgrade():
    # Idempotente: el modelo Contenido no declara search_vector, asi
    # que Base.metadata.create_all no la crea; esta migracion es la
    # fuente. Pero si una corrida previa la dejo a medias, evitamos
    # DuplicateColumn y DuplicateTable en la columna y el indice.
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("contenidos"):
        cols = {c["name"] for c in inspector.get_columns("contenidos")}
        if "search_vector" not in cols:
            op.execute("""
                ALTER TABLE contenidos
                ADD COLUMN search_vector tsvector
                GENERATED ALWAYS AS (
                    setweight(to_tsvector('simple', coalesce(titulo, '')), 'A') ||
                    setweight(to_tsvector('simple', coalesce(descripcion, '')), 'B')
                ) STORED
            """)
        existing_indexes = {ix["name"] for ix in inspector.get_indexes("contenidos")}
        if "ix_contenidos_search" not in existing_indexes:
            op.execute("""
                CREATE INDEX ix_contenidos_search
                ON contenidos USING GIN (search_vector)
            """)


def downgrade():
    op.drop_index("ix_contenidos_search", table_name="contenidos")
    op.drop_column("contenidos", "search_vector")
