"""Add UPLOADING state to media_jobs.

Plan V3 Fase B (linea 47) pide los estados UPLOADING/QUEUED/PROCESSING/
READY/FAILED en media_jobs. Hasta ahora la migracion 20260820_01 solo
incluia QUEUED/PROCESSING/READY/FAILED, lo que dejaba una ventana sin
cobertura: un upload grande (20 GB) podia tardar minutos en subirse a
MinIO sin tener todavia la fila en media_jobs, y un crash de la API a
mitad de subida dejaba un objeto huerfano en MinIO.

Esta migracion agrega UPLOADING al CHECK constraint y agrega la columna
`source_storage_key` como nullable para permitir filas previas a que el
PUT en MinIO devuelva la key. Tambien agrega `started_upload_at` para
distinguir cuando comenzo el upload (no confundir con `started_at` del
procesamiento).
"""
from alembic import op
import sqlalchemy as sa

revision = "20260830_01"
down_revision = "20260828_01"
branch_labels = None
depends_on = None

MEDIA_JOB_STATUSES_WITH_UPLOADING = (
    "UPLOADING",
    "QUEUED",
    "PROCESSING",
    "READY",
    "FAILED",
)


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("media_jobs"):
        return

    # 1) Permitir NULL en source_storage_key: durante UPLOADING todavia
    #    no sabemos la key que MinIO devolvera.
    existing = {col["name"]: col for col in inspector.get_columns("media_jobs")}
    if existing.get("source_storage_key") and not existing["source_storage_key"].get("nullable", True):
        op.alter_column("media_jobs", "source_storage_key", existing_type=sa.String(), nullable=True)

    # 2) Reemplazar el CHECK de status para incluir UPLOADING.
    #    Idempotente: si la tabla fue creada por Base.metadata.create_all
    #    con el modelo actual, el CHECK ya incluye UPLOADING y el
    #    drop+create es innecesario. Chequeamos los valores
    #    permitidos via el inspector.
    existing_check = inspector.get_check_constraints("media_jobs")
    needs_check_update = True
    for ck in existing_check:
        if ck.get("name") == "ck_media_job_status":
            sqltext = (ck.get("sqltext") or "").replace(" ", "").upper()
            if "UPLOADING" in sqltext and "QUEUED" in sqltext:
                needs_check_update = False
            break
    if needs_check_update:
        # drop_constraint falla si el constraint no existe; cuidamos
        # ese caso mirando la lista de check constraints.
        if any(ck.get("name") == "ck_media_job_status" for ck in existing_check):
            op.drop_constraint("ck_media_job_status", "media_jobs", type_="check")
        op.create_check_constraint(
            "ck_media_job_status",
            "media_jobs",
            f"status IN {MEDIA_JOB_STATUSES_WITH_UPLOADING!r}",
        )

    # 3) Columna started_upload_at: cuando arranca el upload a MinIO,
    #    distinta de started_at (cuando el worker arranca a procesar).
    if "started_upload_at" not in existing:
        op.add_column(
            "media_jobs",
            sa.Column("started_upload_at", sa.DateTime(), nullable=True),
        )


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("media_jobs"):
        return

    existing = {col["name"] for col in inspector.get_columns("media_jobs")}
    if "started_upload_at" in existing:
        op.drop_column("media_jobs", "started_upload_at")

    op.drop_constraint("ck_media_job_status", "media_jobs", type_="check")
    op.create_check_constraint(
        "ck_media_job_status",
        "media_jobs",
        "status IN ('QUEUED', 'PROCESSING', 'READY', 'FAILED')",
    )

    # Volver a NOT NULL: cualquier fila en UPLOADING quedaria rota, pero
    # downgrade implica que el caller sabe que esta dejando el sistema
    # en un estado inconsistente.
    op.alter_column("media_jobs", "source_storage_key", existing_type=sa.String(), nullable=False)