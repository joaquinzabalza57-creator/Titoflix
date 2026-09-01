from sqlalchemy import case, func, text, literal_column
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased

from src.db import Calificacion, Contenido, Descarga, Episodio, Genero, MediaJob, Perfil, Temporada, VideoVariant, Vista


class GeneroRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(self, nombre: str) -> Genero:
        genero = Genero(nombre=nombre)
        self.db.add(genero)
        self.db.commit()
        self.db.refresh(genero)
        return genero

    def find_by_id(self, genero_id: int) -> Genero | None:
        return self.db.query(Genero).filter(Genero.id == genero_id).first()

    def find_by_name(self, nombre: str) -> Genero | None:
        return self.db.query(Genero).filter(func.lower(Genero.nombre) == nombre.lower()).first()

    def list_all(self) -> list[Genero]:
        return self.list_all_query().all()

    def list_all_query(self):
        return self.db.query(Genero).order_by(Genero.nombre)

    def update(self, genero_id: int, nombre: str) -> Genero | None:
        genero = self.find_by_id(genero_id)
        if not genero:
            return None

        genero.nombre = nombre
        self.db.commit()
        self.db.refresh(genero)
        return genero

    def delete(self, genero_id: int) -> bool:
        genero = self.find_by_id(genero_id)
        if not genero:
            return False

        self.db.delete(genero)
        self.db.commit()
        return True


class ContenidoRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(
        self,
        titulo: str,
        tipo: str,
        anio: int,
        clasificacion_edad: str,
        descripcion: str | None = None,
        duracion_min: float | None = None,
        generos_ids: list[int] | None = None,
        storage_folder_id: str | None = None,
        video_storage_key: str | None = None,
        video_mime: str | None = None,
        video_size: int | None = None,
        portada_url: str | None = None,
    ) -> Contenido:
        contenido = Contenido(
            titulo=titulo,
            tipo=tipo,
            anio=anio,
            descripcion=descripcion,
            duracion_min=duracion_min,
            clasificacion_edad=clasificacion_edad,
            storage_folder_id=storage_folder_id,
            video_storage_key=video_storage_key,
            video_mime=video_mime,
            video_size=video_size,
            portada_url=portada_url,
        )

        if generos_ids:
            contenido.generos = self.db.query(Genero).filter(Genero.id.in_(generos_ids)).all()

        self.db.add(contenido)
        self.db.commit()
        self.db.refresh(contenido)
        return contenido

    def find_by_id(self, contenido_id: int) -> Contenido | None:
        return self.db.query(Contenido).filter(Contenido.id == contenido_id).first()

    def list_all(self) -> list[Contenido]:
        return self.db.query(Contenido).all()

    def _build_search_query(
        self,
        texto: str | None = None,
        tipo: str | None = None,
        genero_id: int | None = None,
        genero: str | None = None,
        clasificacion_edad: str | None = None,
        ordenar: str | None = None,
    ):
        """Build the search query with optional FTS ranking (used by search and search_query)."""
        query = self.db.query(Contenido)
        needs_distinct = False
        use_fts = texto and self.db.bind.dialect.name == "postgresql"

        if use_fts:
            ts_query = func.plainto_tsquery("simple", texto)
            query = query.filter(
                Contenido.search_vector.op("@@")(ts_query)
            )
            query = query.add_columns(
                func.ts_rank(Contenido.search_vector, ts_query).label("rank")
            )
        elif texto:
            query = query.filter(Contenido.titulo.ilike(f"%{texto}%"))

        if tipo:
            query = query.filter(Contenido.tipo == tipo)

        if clasificacion_edad:
            query = query.filter(Contenido.clasificacion_edad == clasificacion_edad)

        if genero_id:
            query = query.join(Contenido.generos).filter(Genero.id == genero_id)
            needs_distinct = True
        elif genero:
            query = query.join(Contenido.generos).filter(Genero.nombre.ilike(genero))
            needs_distinct = True

        if use_fts:
            query = query.order_by(literal_column("rank").desc(), Contenido.titulo.asc())
        elif ordenar == "anio_desc":
            query = query.order_by(Contenido.anio.desc(), Contenido.titulo.asc())
        else:
            query = query.order_by(Contenido.titulo.asc())

        if needs_distinct:
            query = query.distinct()

        return query

    def search(
        self,
        texto: str | None = None,
        tipo: str | None = None,
        genero_id: int | None = None,
        genero: str | None = None,
        clasificacion_edad: str | None = None,
        ordenar: str | None = None,
    ) -> list[Contenido]:
        query = self._build_search_query(texto, tipo, genero_id, genero, clasificacion_edad, ordenar)
        results = query.all()
        if texto and self.db.bind.dialect.name == "postgresql":
            return [row[0] if isinstance(row, tuple) else row for row in results]
        return results

    def search_query(
        self,
        texto: str | None = None,
        tipo: str | None = None,
        genero_id: int | None = None,
        genero: str | None = None,
        clasificacion_edad: str | None = None,
        ordenar: str | None = None,
    ):
        """Return the SQLAlchemy query object for pagination (used by service layer)."""
        return self._build_search_query(texto, tipo, genero_id, genero, clasificacion_edad, ordenar)

    def top_query(self, genero: str | None = None):
        """Devuelve la query de los contenidos mas vistos sin ejecutar.

        Pensada para que el router aplique paginacion encima.
        """
        vista_contenido = aliased(Vista)
        vista_episodio = aliased(Vista)
        total_vistas = (
            func.count(func.distinct(vista_contenido.id))
            + func.count(func.distinct(vista_episodio.id))
        )

        query = (
            self.db.query(Contenido)
            .outerjoin(vista_contenido, vista_contenido.contenido_id == Contenido.id)
            .outerjoin(Temporada, Temporada.contenido_id == Contenido.id)
            .outerjoin(Episodio, Episodio.temporada_id == Temporada.id)
            .outerjoin(vista_episodio, vista_episodio.episodio_id == Episodio.id)
            .filter(
                (vista_contenido.terminado.is_(True))
                | (vista_episodio.terminado.is_(True))
            )
        )

        if genero:
            query = query.join(Contenido.generos).filter(Genero.nombre.ilike(genero))

        return (
            query.group_by(Contenido.id)
            .order_by(total_vistas.desc(), Contenido.titulo.asc())
        )

    def top(self, limit: int = 10, genero: str | None = None) -> list[Contenido]:
        return self.top_query(genero=genero).limit(limit).all()

    def recommendations_for_profile(
        self,
        perfil_id: int,
        limit: int = 10,
        only_atp: bool = False,
    ) -> list[Contenido]:
        vistas = (
            self.db.query(Vista)
            .filter(Vista.perfil_id == perfil_id)
            .order_by(Vista.fecha.desc())
            .all()
        )
        finished_ids: set[int] = set()
        genre_scores: dict[int, int] = {}

        for vista in vistas:
            contenido = vista.contenido
            if vista.episodio and vista.episodio.temporada:
                contenido = vista.episodio.temporada.contenido
            if not contenido:
                continue
            if vista.terminado:
                finished_ids.add(contenido.id)
            seconds = int(vista.segundos_vistos or 0)
            for genero in contenido.generos:
                genre_scores[genero.id] = genre_scores.get(genero.id, 0) + seconds

        query = self.db.query(Contenido)
        if only_atp:
            query = query.filter(Contenido.clasificacion_edad == "ATP")

        if finished_ids:
            query = query.filter(~Contenido.id.in_(finished_ids))

        if genre_scores:
            genre_score = case(
                genre_scores,
                value=Genero.id,
                else_=0,
            )
            return (
                query.join(Contenido.generos)
                .filter(Genero.id.in_(list(genre_scores.keys())))
                .group_by(Contenido.id)
                .order_by(func.max(genre_score).desc(), Contenido.titulo.asc())
                .limit(limit)
                .all()
            )

        return query.order_by(Contenido.titulo.asc()).limit(limit).all()

    def update(self, contenido_id: int, **fields) -> Contenido | None:
        generos_ids = fields.pop("generos_ids", None)
        contenido = self.find_by_id(contenido_id)
        if not contenido:
            return None

        for key, value in fields.items():
            setattr(contenido, key, value)

        if generos_ids is not None:
            contenido.generos = self.db.query(Genero).filter(Genero.id.in_(generos_ids)).all()

        self.db.commit()
        self.db.refresh(contenido)
        return contenido

    def delete(self, contenido_id: int) -> bool:
        contenido = self.find_by_id(contenido_id)
        if not contenido:
            return False

        self.db.delete(contenido)
        self.db.commit()
        return True


class VideoVariantRepository:
    def __init__(self, db: Session):
        self.db = db

    def upsert_for_contenido(
        self,
        contenido_id: int,
        quality: str,
        video_storage_key: str,
        video_mime: str | None,
        video_size: int | None,
    ) -> VideoVariant:
        variant = (
            self.db.query(VideoVariant)
            .filter(VideoVariant.contenido_id == contenido_id, VideoVariant.quality == quality)
            .first()
        )
        if not variant:
            variant = VideoVariant(contenido_id=contenido_id, quality=quality)
            self.db.add(variant)

        variant.video_storage_key = video_storage_key
        variant.video_mime = video_mime
        variant.video_size = video_size
        self.db.commit()
        self.db.refresh(variant)
        return variant

    def replace_for_contenido(
        self,
        contenido_id: int,
        variants: dict[str, dict],
    ) -> None:
        existing = (
            self.db.query(VideoVariant)
            .filter(VideoVariant.contenido_id == contenido_id)
            .all()
        )
        for variant in existing:
            if variant.quality not in variants:
                self.db.delete(variant)

        for quality, data in variants.items():
            variant = next((item for item in existing if item.quality == quality), None)
            if not variant:
                variant = VideoVariant(contenido_id=contenido_id, quality=quality)
                self.db.add(variant)
            variant.video_storage_key = data["video_storage_key"]
            variant.video_mime = data.get("video_mime")
            variant.video_size = data.get("video_size")

        self.db.commit()

    def upsert_for_episodio(
        self,
        episodio_id: int,
        quality: str,
        video_storage_key: str,
        video_mime: str | None,
        video_size: int | None,
    ) -> VideoVariant:
        variant = (
            self.db.query(VideoVariant)
            .filter(VideoVariant.episodio_id == episodio_id, VideoVariant.quality == quality)
            .first()
        )
        if not variant:
            variant = VideoVariant(episodio_id=episodio_id, quality=quality)
            self.db.add(variant)

        variant.video_storage_key = video_storage_key
        variant.video_mime = video_mime
        variant.video_size = video_size
        self.db.commit()
        self.db.refresh(variant)
        return variant

    def replace_for_episodio(
        self,
        episodio_id: int,
        variants: dict[str, dict],
    ) -> None:
        existing = (
            self.db.query(VideoVariant)
            .filter(VideoVariant.episodio_id == episodio_id)
            .all()
        )
        for variant in existing:
            if variant.quality not in variants:
                self.db.delete(variant)

        for quality, data in variants.items():
            variant = next((item for item in existing if item.quality == quality), None)
            if not variant:
                variant = VideoVariant(episodio_id=episodio_id, quality=quality)
                self.db.add(variant)
            variant.video_storage_key = data["video_storage_key"]
            variant.video_mime = data.get("video_mime")
            variant.video_size = data.get("video_size")

        self.db.commit()


class MediaJobRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(
        self,
        media_type: str,
        target_id: int,
        source_storage_key: str | None = None,
        status: str = "QUEUED",
        started_upload_at: bool = False,
    ) -> MediaJob:
        job = MediaJob(
            media_type=media_type,
            target_id=target_id,
            source_storage_key=source_storage_key,
            status=status,
        )
        if started_upload_at:
            job.started_upload_at = func.now()
        self.db.add(job)
        self.db.commit()
        self.db.refresh(job)
        return job

    def find_by_id(self, job_id: str) -> MediaJob | None:
        return self.db.query(MediaJob).filter(MediaJob.id == job_id).first()

    def list_recent(self, limit: int = 50) -> list[MediaJob]:
        return self.list_recent_query(limit=limit).all()

    def list_recent_query(self, limit: int = 50):
        return self.db.query(MediaJob).order_by(MediaJob.created_at.desc()).limit(limit)

    def find_ready_with_original(self, older_than) -> list[MediaJob]:
        """Devuelve jobs READY con original en MinIO terminado antes de `older_than`.

        Usado por `scripts/cleanup_originals.py` para liberar espacio.
        Solo incluye jobs que efectivamente tienen source_storage_key (al
       gunos ya pueden haber sido limpiados por corridas anteriores).
        """
        return (
            self.db.query(MediaJob)
            .filter(
                MediaJob.status == "READY",
                MediaJob.source_storage_key.isnot(None),
                MediaJob.finished_at.isnot(None),
                MediaJob.finished_at < older_than,
            )
            .order_by(MediaJob.finished_at.asc())
            .all()
        )

    def clear_source_storage_key(self, job_id: str) -> MediaJob | None:
        """Marca el original como eliminado (la fila sigue siendo READY)."""
        return self.update_fields(job_id, source_storage_key=None)

    def update_fields(self, job_id: str, **fields) -> MediaJob | None:
        job = self.find_by_id(job_id)
        if not job:
            return None

        for key, value in fields.items():
            setattr(job, key, value)

        self.db.commit()
        self.db.refresh(job)
        return job

    def mark_uploading_done(self, job_id: str, source_storage_key: str) -> MediaJob | None:
        """Transiciona UPLOADING -> QUEUED tras el PUT exitoso en MinIO."""
        return self.update_fields(
            job_id,
            status="QUEUED",
            source_storage_key=source_storage_key,
            started_upload_at=None,
        )

    def mark_uploading_failed(self, job_id: str, error: str) -> MediaJob | None:
        """Transiciona UPLOADING -> FAILED cuando falla el PUT a MinIO."""
        return self.update_fields(
            job_id,
            status="FAILED",
            error=error,
            finished_at=func.now(),
        )

    def mark_processing(self, job_id: str) -> MediaJob | None:
        return self.update_fields(
            job_id,
            status="PROCESSING",
            error=None,
            started_at=func.now(),
        )

    def mark_failed(self, job_id: str, error: str) -> MediaJob | None:
        return self.update_fields(
            job_id,
            status="FAILED",
            error=error,
            finished_at=func.now(),
        )

    def mark_ready(self, job_id: str) -> MediaJob | None:
        return self.update_fields(
            job_id,
            status="READY",
            error=None,
            progress=100,
            finished_at=func.now(),
        )

    def reset_stale_processing(self) -> list[MediaJob]:
        """Devuelve a QUEUED los jobs que quedaron en PROCESSING (crash del worker)."""
        stale = (
            self.db.query(MediaJob)
            .filter(MediaJob.status == "PROCESSING")
            .all()
        )
        for job in stale:
            job.status = "QUEUED"
            job.error = None
            job.started_at = None
        if stale:
            self.db.commit()
            for job in stale:
                self.db.refresh(job)
        return stale

    def reset_stale_uploading(self) -> list[MediaJob]:
        """Marca como FAILED los jobs en UPLOADING de procesos que se cayeron.

        No se reencolan: el PUT a MinIO quedo incompleto y volver a
        intentarlo apuntaria a un objeto parcial. Requiere que el admin
        suba de nuevo el video.
        """
        stale = (
            self.db.query(MediaJob)
            .filter(MediaJob.status == "UPLOADING")
            .all()
        )
        for job in stale:
            job.status = "FAILED"
            job.error = "Subida a MinIO interrumpida (crash de la API)"
            job.finished_at = func.now()
        if stale:
            self.db.commit()
            for job in stale:
                self.db.refresh(job)

    def delete_for_target(self, media_type: str, target_id: int) -> int:
        """Borra los media_jobs asociados a un contenido o episodio.

        Usado por el cleanup de contenido/episodio para no dejar filas
        huerfanas cuyo target_id ya no existe. Devuelve la cantidad
        eliminada.
        """
        count = (
            self.db.query(MediaJob)
            .filter(
                MediaJob.media_type == media_type,
                MediaJob.target_id == target_id,
            )
            .delete(synchronize_session=False)
        )
        if count:
            self.db.commit()
        return count


class TemporadaRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(
        self,
        contenido_id: int,
        numero: int,
        anio: int,
        storage_folder_id: str | None = None,
    ) -> Temporada:
        temporada = Temporada(
            contenido_id=contenido_id,
            numero=numero,
            anio=anio,
            storage_folder_id=storage_folder_id,
        )
        self.db.add(temporada)
        self.db.commit()
        self.db.refresh(temporada)
        return temporada

    def find_by_id(self, temporada_id: int) -> Temporada | None:
        return self.db.query(Temporada).filter(Temporada.id == temporada_id).first()

    def list_by_contenido(self, contenido_id: int) -> list[Temporada]:
        return (
            self.db.query(Temporada)
            .filter(Temporada.contenido_id == contenido_id)
            .order_by(Temporada.numero)
            .all()
        )

    def update(self, temporada_id: int, **fields) -> Temporada | None:
        temporada = self.find_by_id(temporada_id)
        if not temporada:
            return None

        for key, value in fields.items():
            setattr(temporada, key, value)

        self.db.commit()
        self.db.refresh(temporada)
        return temporada

    def delete(self, temporada_id: int) -> bool:
        temporada = self.find_by_id(temporada_id)
        if not temporada:
            return False

        self.db.delete(temporada)
        self.db.commit()
        return True


class EpisodioRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(
        self,
        temporada_id: int,
        numero: int,
        titulo: str,
        duracion_min: float,
        storage_folder_id: str | None = None,
        video_storage_key: str | None = None,
        video_mime: str | None = None,
        video_size: int | None = None,
        thumbnail_url: str | None = None,
    ) -> Episodio:
        episodio = Episodio(
            temporada_id=temporada_id,
            numero=numero,
            titulo=titulo,
            duracion_min=duracion_min,
            storage_folder_id=storage_folder_id,
            video_storage_key=video_storage_key,
            video_mime=video_mime,
            video_size=video_size,
            thumbnail_url=thumbnail_url,
        )
        self.db.add(episodio)
        self.db.commit()
        self.db.refresh(episodio)
        return episodio

    def find_by_id(self, episodio_id: int) -> Episodio | None:
        return self.db.query(Episodio).filter(Episodio.id == episodio_id).first()

    def list_by_temporada(self, temporada_id: int) -> list[Episodio]:
        return (
            self.db.query(Episodio)
            .filter(Episodio.temporada_id == temporada_id)
            .order_by(Episodio.numero)
            .all()
        )

    def query_by_temporada(self, temporada_id: int):
        return (
            self.db.query(Episodio)
            .filter(Episodio.temporada_id == temporada_id)
            .order_by(Episodio.numero)
        )

    def update(self, episodio_id: int, **fields) -> Episodio | None:
        episodio = self.find_by_id(episodio_id)
        if not episodio:
            return None

        for key, value in fields.items():
            setattr(episodio, key, value)

        self.db.commit()
        self.db.refresh(episodio)
        return episodio

    def delete(self, episodio_id: int) -> bool:
        episodio = self.find_by_id(episodio_id)
        if not episodio:
            return False

        self.db.delete(episodio)
        self.db.commit()
        return True


class VistaRepository:
    def __init__(self, db: Session):
        self.db = db

    def find_by_perfil_and_episodio(self, perfil_id: int, episodio_id: int) -> Vista | None:
        return (
            self.db.query(Vista)
            .filter(Vista.perfil_id == perfil_id, Vista.episodio_id == episodio_id)
            .first()
        )

    def find_by_perfil_and_contenido(self, perfil_id: int, contenido_id: int) -> Vista | None:
        return (
            self.db.query(Vista)
            .filter(Vista.perfil_id == perfil_id, Vista.contenido_id == contenido_id)
            .first()
        )

    def find_existing(
        self,
        perfil_id: int,
        episodio_id: int | None = None,
        contenido_id: int | None = None,
    ) -> Vista | None:
        if episodio_id is not None:
            return self.find_by_perfil_and_episodio(perfil_id, episodio_id)

        if contenido_id is not None:
            return self.find_by_perfil_and_contenido(perfil_id, contenido_id)

        return None

    def create_or_update(
        self,
        perfil_id: int,
        segundos_vistos: int,
        terminado: bool,
        episodio_id: int | None = None,
        contenido_id: int | None = None,
    ) -> Vista:
        vista = self.find_existing(
            perfil_id=perfil_id,
            episodio_id=episodio_id,
            contenido_id=contenido_id,
        )

        if not vista:
            vista = Vista(
                perfil_id=perfil_id,
                episodio_id=episodio_id,
                contenido_id=contenido_id,
            )
            self.db.add(vista)

        vista.segundos_vistos = segundos_vistos
        vista.terminado = terminado
        vista.fecha = func.now()

        try:
            self.db.commit()
        except IntegrityError:
            self.db.rollback()
            vista = self.find_existing(
                perfil_id=perfil_id,
                episodio_id=episodio_id,
                contenido_id=contenido_id,
            )
            if vista is None:
                raise
            vista.segundos_vistos = segundos_vistos
            vista.terminado = terminado
            vista.fecha = func.now()
            self.db.commit()
        self.db.refresh(vista)
        return vista

    def list_by_perfil(self, perfil_id: int) -> list[Vista]:
        return (
            self.db.query(Vista)
            .filter(Vista.perfil_id == perfil_id)
            .order_by(Vista.fecha.desc())
            .all()
        )

    def delete(
        self,
        perfil_id: int,
        episodio_id: int | None = None,
        contenido_id: int | None = None,
    ) -> bool:
        vista = self.find_existing(
            perfil_id=perfil_id,
            episodio_id=episodio_id,
            contenido_id=contenido_id,
        )
        if not vista:
            return False

        self.db.delete(vista)
        self.db.commit()
        return True

    def continuar_viendo(self, perfil_id: int) -> list[Vista]:
        return (
            self.db.query(Vista)
            .filter(
                Vista.perfil_id == perfil_id,
                Vista.terminado.is_(False),
                Vista.segundos_vistos > 0,
            )
            .order_by(Vista.fecha.desc())
            .all()
        )


class DescargaRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(
        self,
        perfil_id: int,
        vence_en,
        episodio_id: int | None = None,
        contenido_id: int | None = None,
    ) -> Descarga:
        descarga = Descarga(
            perfil_id=perfil_id,
            episodio_id=episodio_id,
            contenido_id=contenido_id,
            vence_en=vence_en,
        )
        self.db.add(descarga)
        self.db.commit()
        self.db.refresh(descarga)
        return descarga

    def find_by_id(self, descarga_id: int) -> Descarga | None:
        return self.db.query(Descarga).filter(Descarga.id == descarga_id).first()

    def list_by_perfil(self, perfil_id: int) -> list[Descarga]:
        return (
            self.db.query(Descarga)
            .filter(Descarga.perfil_id == perfil_id)
            .order_by(Descarga.fecha_descarga.desc())
            .all()
        )

    def active_count_by_cuenta(self, cuenta_id: int, now) -> int:
        return (
            self.db.query(Descarga)
            .join(Descarga.perfil)
            .filter(
                Descarga.eliminada.is_(False),
                Descarga.vence_en > now,
                Perfil.cuenta_id == cuenta_id,
            )
            .count()
        )

    def mark_deleted(self, descarga_id: int) -> Descarga | None:
        descarga = self.find_by_id(descarga_id)
        if not descarga:
            return None
        descarga.eliminada = True
        self.db.commit()
        self.db.refresh(descarga)
        return descarga


class CalificacionRepository:
    def __init__(self, db: Session):
        self.db = db

    def find_by_perfil_and_contenido(self, perfil_id: int, contenido_id: int) -> Calificacion | None:
        return (
            self.db.query(Calificacion)
            .filter(
                Calificacion.perfil_id == perfil_id,
                Calificacion.contenido_id == contenido_id,
            )
            .first()
        )

    def create_or_update(
        self,
        perfil_id: int,
        contenido_id: int,
        puntaje: int,
    ) -> Calificacion:
        calificacion = self.find_by_perfil_and_contenido(perfil_id, contenido_id)

        if not calificacion:
            calificacion = Calificacion(perfil_id=perfil_id, contenido_id=contenido_id)
            self.db.add(calificacion)

        calificacion.puntaje = puntaje

        self.db.commit()
        self.db.refresh(calificacion)
        return calificacion

    def list_by_contenido(self, contenido_id: int) -> list[Calificacion]:
        return self.db.query(Calificacion).filter(Calificacion.contenido_id == contenido_id).all()

    def list_by_perfil(self, perfil_id: int) -> list[Calificacion]:
        return self.db.query(Calificacion).filter(Calificacion.perfil_id == perfil_id).all()

    def delete(self, perfil_id: int, contenido_id: int) -> bool:
        calificacion = self.find_by_perfil_and_contenido(perfil_id, contenido_id)
        if not calificacion:
            return False

        self.db.delete(calificacion)
        self.db.commit()
        return True
