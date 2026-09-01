"""Add full-text search vector and GIN index to episodios.

Plan V4 Fase E.4 pedia extender el full-text search a la tabla
episodios (la migracion 20260822_01 lo hizo en contenidos). Mismo
patron: columna generada STORED y indice GIN.

La migracion es idempotente: si la columna o el indice ya existen
(Base.metadata.create_all los creo antes de que arranque Alembic),
sale sin error.
"""
from alembic import op
import sqlalchemy as sa

revision = "20260831_02"
down_revision = "20260831_01"
branch_labels = None
depends_on = None


def upgrade():
    # Idempotente: si Base.metadata.create_all dejo una columna tsvector
    # simple (no STORED) por agregar search_vector al modelo, la
    # convertimos a GENERATED ALWAYS ... STORED para que Postgres
    # mantenga el FTS al dia sin triggers ni cron.
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("episodios"):
        return

    cols = {c["name"] for c in inspector.get_columns("episodios")}
    if "search_vector" in cols:
        is_generated = bind.execute(sa.text("""
            SELECT EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_name='episodios'
                  AND column_name='search_vector'
                  AND is_generated = 'ALWAYS'
            )
        """)).scalar()
        if not is_generated:
            op.execute("ALTER TABLE episodios DROP COLUMN search_vector")
            cols.discard("search_vector")
    if "search_vector" not in cols:
        op.execute("""
            ALTER TABLE episodios
            ADD COLUMN search_vector tsvector
            GENERATED ALWAYS AS (
                setweight(to_tsvector('simple', coalesce(titulo, '')), 'A')
            ) STORED
        """)

    existing_indexes = {ix["name"] for ix in inspector.get_indexes("episodios")}
    if "ix_episodios_search" not in existing_indexes:
        op.execute("""
            CREATE INDEX ix_episodios_search
            ON episodios USING GIN (search_vector)
        """)


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("episodios"):
        return
    indexes = {ix["name"] for ix in inspector.get_indexes("episodios")}
    if "ix_episodios_search" in indexes:
        op.drop_index("ix_episodios_search", table_name="episodios")
    cols = {c["name"] for c in inspector.get_columns("episodios")}
    if "search_vector" in cols:
        op.drop_column("episodios", "search_vector")