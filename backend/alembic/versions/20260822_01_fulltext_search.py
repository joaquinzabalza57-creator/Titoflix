"""Add full-text search vector and GIN index to contenidos."""
from alembic import op
import sqlalchemy as sa

revision = "20260822_01"
down_revision = "20260820_02"
branch_labels = None
depends_on = None


def upgrade():
    # Idempotente: desde la adicion de Contenido.search_vector en el
    # modelo, Base.metadata.create_all crea una columna tsvector simple
    # (sin GENERATED). Si la columna ya existe pero como columna
    # "muerta" (no STORED), la dropeamos y la recreamos como GENERATED
    # ALWAYS ... STORED para que Postgres mantenga el indice al dia.
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("contenidos"):
        return

    cols = {c["name"] for c in inspector.get_columns("contenidos")}
    if "search_vector" in cols:
        # Detectar si es GENERATED: psql expone 'is_generated' o
        # 'identity' en pg_attribute.attgenerated; usamos INFORMATION_SCHEMA
        # GENERATED_COLUMNS si existe.
        is_generated = bind.execute(sa.text("""
            SELECT EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_name='contenidos'
                  AND column_name='search_vector'
                  AND is_generated = 'ALWAYS'
            )
        """)).scalar()
        if not is_generated:
            op.execute("ALTER TABLE contenidos DROP COLUMN search_vector")
            cols.discard("search_vector")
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
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("contenidos"):
        return
    indexes = {ix["name"] for ix in inspector.get_indexes("contenidos")}
    if "ix_contenidos_search" in indexes:
        op.drop_index("ix_contenidos_search", table_name="contenidos")
    cols = {c["name"] for c in inspector.get_columns("contenidos")}
    if "search_vector" in cols:
        op.drop_column("contenidos", "search_vector")
