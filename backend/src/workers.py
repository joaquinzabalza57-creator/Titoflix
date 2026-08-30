import tempfile
from pathlib import Path

import dramatiq
from dramatiq.brokers.redis import RedisBroker

from src.config import settings
from src.db import SessionLocal
from src.repositories import (
    ContenidoRepository,
    EpisodioRepository,
    MediaJobRepository,
    VideoVariantRepository,
)
from src.services.storage_service import StorageService
from src.services.video_processing_service import VideoProcessingService

dramatiq.set_broker(RedisBroker(url=settings.REDIS_URL))


def _variant_uploads_to_payload(variants) -> dict[str, dict]:
    return {
        quality: {
            "video_storage_key": upload.object_key,
            "video_mime": upload.mime_type,
            "video_size": upload.size,
        }
        for quality, upload in variants.items()
    }


def _store_episode_thumbnail(processed, episodio, temporada) -> str | None:
    if not processed.thumbnail:
        return None

    return StorageService().upload_asset_bytes(
        payload=processed.thumbnail,
        filename=f"episodio-{episodio.id}-thumbnail.jpg",
        mime_type=processed.thumbnail_mime,
        asset_prefix=(
            f"{settings.S3_ASSETS_PREFIX.strip('/')}/contenidos/{temporada.contenido_id}/"
            f"temporadas/{temporada.id}/episodios/{episodio.id}/miniaturas"
        ),
    ).object_key


def _resolve_target(db, job):
    if job.media_type == "episodio":
        return EpisodioRepository(db).find_by_id(job.target_id)
    return ContenidoRepository(db).find_by_id(job.target_id)


def reset_stale_processing_jobs() -> int:
    """Devuelve a QUEUED los jobs que quedaron en PROCESSING por un crash del worker y los re-encola.

    Ademas marca como FAILED los jobs que quedaron en UPLOADING: la API
    se cayo a mitad de subida a MinIO y volver a intentarlo apuntaria a
    un objeto parcial. El admin debe subir el video de nuevo.
    """
    with SessionLocal() as db:
        job_repo = MediaJobRepository(db)
        stale_processing = job_repo.reset_stale_processing()
        stale_uploading = job_repo.reset_stale_uploading()
    for job in stale_processing:
        process_media_job.send(job.id)
    return len(stale_processing) + len(stale_uploading)


@dramatiq.actor(queue_name="media", max_retries=3)
def process_media_job(job_id: str):
    """Descarga el original de MinIO, transcodifica las variantes y actualiza el recurso."""
    with SessionLocal() as db:
        job_repo = MediaJobRepository(db)
        job = job_repo.find_by_id(job_id)
        if not job:
            return
        # READY es terminal (no reprocesar). UPLOADING indica que el
        # job llego a la cola antes de que terminara la subida; marcamos
        # FAILED y dejamos que el admin lo reintente tras resubir el video.
        if job.status == "READY":
            return
        if job.status == "UPLOADING":
            job_repo.mark_failed(job_id, "Job en UPLOADING al ser procesado; subida a MinIO no termino")
            return

        job_repo.mark_processing(job_id)
        job_repo.update_fields(job_id, attempts=(job.attempts or 0) + 1, progress=10)

        target = _resolve_target(db, job)
        if target is None:
            job_repo.mark_failed(job_id, "El recurso asociado al job no existe")
            return

        try:
            storage = StorageService()
            with tempfile.TemporaryDirectory(prefix="titoflix-media-") as temp_dir:
                temp_path = Path(temp_dir)
                source_path = temp_path / "source"
                storage.download_to_file(job.source_storage_key, source_path)
                job_repo.update_fields(job_id, progress=40)

                processed = VideoProcessingService(storage).process_source_file(
                    source_path=source_path,
                    parent_folder_id=target.storage_folder_id,
                )
                job_repo.update_fields(job_id, progress=80)

            video = processed.max_variant
            if job.media_type == "episodio":
                thumbnail_url = _store_episode_thumbnail(processed, target, target.temporada)
                if target.thumbnail_url and target.thumbnail_url.startswith(
                    f"{settings.S3_ASSETS_PREFIX.strip('/')}/"
                ):
                    storage.delete_object(target.thumbnail_url)
                EpisodioRepository(db).update(
                    target.id,
                    video_storage_key=video.object_key,
                    video_mime=video.mime_type,
                    video_size=video.size,
                    duracion_min=processed.duration_min,
                    thumbnail_url=thumbnail_url,
                    hls_storage_key=processed.hls_storage_key,
                )
                VideoVariantRepository(db).replace_for_episodio(
                    episodio_id=target.id,
                    variants=_variant_uploads_to_payload(processed.variants),
                )
            else:
                ContenidoRepository(db).update(
                    target.id,
                    video_storage_key=video.object_key,
                    video_mime=video.mime_type,
                    video_size=video.size,
                    duracion_min=processed.duration_min,
                    hls_storage_key=processed.hls_storage_key,
                )
                VideoVariantRepository(db).replace_for_contenido(
                    contenido_id=target.id,
                    variants=_variant_uploads_to_payload(processed.variants),
                )

            job_repo.mark_ready(job_id)
        except Exception as exc:
            job_repo.mark_failed(job_id, str(exc)[:500])
            raise


# Al arrancar el proceso (API o worker) se recuperan jobs huerfanos: los jobs que
# quedaron en PROCESSING por un crash vuelven a QUEUED y se re-encolan.
reset_stale_processing_jobs()