"""Add media_jobs table for the async media pipeline."""
from alembic import op
import sqlalchemy as sa

revision = "20260820_01"
down_revision = "20260819_01"
branch_labels = None
depends_on = None

MEDIA_JOB_STATUSES = ("QUEUED", "PROCESSING", "READY", "FAILED")
MEDIA_JOB_TYPES = ("pelicula", "episodio")


def upgrade():
    # Idempotente: en una corrida limpia la migracion previa
    # (20260819_01) ya crea la tabla via Base.metadata.create_all con
    # la forma actual del modelo. Si la tabla existe, solo nos
    # aseguramos de que los indices esten; el CHECK constraint lo
    # mantiene el modelo (y la migracion 20260830_01 ajusta los
    # valores permitidos si es necesario).
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("media_jobs"):
        op.create_table(
            "media_jobs",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("media_type", sa.String(), nullable=False),
            sa.Column("target_id", sa.Integer(), nullable=False),
            sa.Column("status", sa.String(), nullable=False, server_default="QUEUED"),
            sa.Column("source_storage_key", sa.String(), nullable=False),
            sa.Column("error", sa.String(), nullable=True),
            sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("progress", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("started_at", sa.DateTime(), nullable=True),
            sa.Column("finished_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint(
                f"status IN {MEDIA_JOB_STATUSES!r}",
                name="ck_media_job_status",
            ),
            sa.CheckConstraint(
                f"media_type IN {MEDIA_JOB_TYPES!r}",
                name="ck_media_job_type",
            ),
        )
    existing_indexes = {ix["name"] for ix in inspector.get_indexes("media_jobs")}
    if "ix_media_jobs_status" not in existing_indexes:
        op.create_index("ix_media_jobs_status", "media_jobs", ["status"])
    if "ix_media_jobs_target" not in existing_indexes:
        op.create_index(
            "ix_media_jobs_target",
            "media_jobs",
            ["media_type", "target_id"],
        )


def downgrade():
    op.drop_index("ix_media_jobs_target", table_name="media_jobs")
    op.drop_index("ix_media_jobs_status", table_name="media_jobs")
    op.drop_table("media_jobs")