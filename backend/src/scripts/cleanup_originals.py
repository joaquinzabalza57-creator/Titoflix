"""Limpia los originales en MinIO de jobs READY con mas de N dias.

Plan V3 Fase B: politica de retencion de originales. Los originales se
conservan en MinIO bajo media/<carpeta>/*-original para permitir
reprocesamiento. Cuando un job esta READY y su finished_at supera
MEDIA_ORIGINAL_RETENTION_DAYS (default 30), el original se puede borrar
de MinIO y la fila media_jobs conserva todo lo demas (status=READY,
attempts, error, etc) pero con source_storage_key=NULL.

Uso:
  docker compose exec backend python -m src.scripts.cleanup_originals
  docker compose exec backend python -m src.scripts.cleanup_originals --dry-run
  docker compose exec backend python -m src.scripts.cleanup_originals --days-override 7

El script es idempotente: si vuelve a correr, los jobs que ya tienen
source_storage_key=NULL no aparecen en la consulta.
"""
import argparse
from datetime import datetime, timedelta

from src.config.env import settings
from src.db.connection import SessionLocal
from src.repositories.product_repository import MediaJobRepository
from src.services.storage_service import StorageService


def _resolve_days(args) -> int:
    if args.days_override is not None:
        return args.days_override
    return settings.MEDIA_ORIGINAL_RETENTION_DAYS


def _validate_days_override(value: str) -> int:
    try:
        n = int(value)
    except ValueError:
        raise argparse.ArgumentTypeError(f"debe ser un entero, recibio {value!r}")
    if n < 0:
        raise argparse.ArgumentTypeError("no puede ser negativo")
    return n


def main():
    parser = argparse.ArgumentParser(
        description="Elimina originales de MinIO de jobs READY con mas de N dias.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Lista lo que se borraria sin tocar MinIO ni la base.",
    )
    parser.add_argument(
        "--days-override",
        type=_validate_days_override,
        default=None,
        help="Sobreescribe MEDIA_ORIGINAL_RETENTION_DAYS (en dias).",
    )
    args = parser.parse_args()

    days = _resolve_days(args)
    # El schema guarda finished_at como TIMESTAMP WITHOUT TIME ZONE;
    # comparamos con la hora actual en UTC naive para no introducir
    # nuevos husos horarios en un campo historicamente naive.
    cutoff = datetime.utcnow() - timedelta(days=days)

    print(f"Limpiando originales de jobs READY con finished_at < {cutoff.isoformat()}")
    print(f"  (retencion configurada: {days} dias; dry-run={args.dry_run})")

    with SessionLocal() as db:
        repo = MediaJobRepository(db)
        jobs = repo.find_ready_with_original(cutoff)
        if not jobs:
            print("Nada para limpiar.")
            return 0

        storage = StorageService() if not args.dry_run else None

        deleted = 0
        skipped = 0
        for job in jobs:
            key = job.source_storage_key
            target = f"{job.media_type}#{job.target_id}"
            age_days = (
                (datetime.utcnow() - job.finished_at).days
                if job.finished_at is not None
                else "?"
            )
            if args.dry_run:
                print(f"  [dry-run] {target} job={job.id} key={key} edad={age_days}d")
                deleted += 1
                continue
            try:
                storage.delete_object(key)
            except Exception as exc:
                # No es fatal: dejamos la fila intacta y seguimos con el resto.
                # El operador puede reintentar; en una siguiente corrida el job
                # seguira apareciendo si no se borro.
                print(f"  [error] {target} job={job.id} no se pudo borrar {key}: {exc}")
                skipped += 1
                continue
            repo.clear_source_storage_key(job.id)
            print(f"  [ok] {target} job={job.id} key={key} edad={age_days}d")
            deleted += 1

        print(f"Listo: {deleted} originales eliminados, {skipped} con error.")
        return 0


if __name__ == "__main__":
    raise SystemExit(main())