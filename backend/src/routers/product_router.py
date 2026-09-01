from datetime import datetime, timedelta
import mimetypes
import posixpath
import re
from urllib.parse import quote, urlsplit

import httpx
from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile, status
from fastapi.responses import Response, StreamingResponse
from sqlalchemy.orm import Session

from src.db import get_db
from src.db.models import Cuenta, Descarga, Perfil
from src.repositories import AuditLogRepository, ContenidoRepository, EpisodioRepository
from src.config import settings
from src.dtos import (
    CreateCalificacionDTO,
    CreateContenidoDTO,
    CreateEpisodioDTO,
    CreateTemporadaDTO,
    CreateVistaDTO,
    PerfilAuthDTO,
    CalificacionResponseDTO,
    ContenidoResponseDTO,
    ContinuarViendoResponseDTO,
    CreateDescargaDTO,
    DescargaResponseDTO,
    EpisodioResponseDTO,
    GeneroResponseDTO,
    MediaJobResponseDTO,
    TemporadaResponseDTO,
    UpdateContenidoDTO,
    VistaResponseDTO,
    ReporteVisualizacionDTO,
)
from src.schemas.auth_schema import PerfilAuthResponseSchema, PerfilAuthSchema
from src.middlewares import (
    get_current_user_from_swagger,
    get_optional_current_user_from_swagger,
    get_owned_profile,
    is_admin_user,
    require_admin,
)
from src.schemas.product_schema import (
    AddMiListaSchema,
    CreateEpisodioSchema,
    CreateDescargaSchema,
    CreateTemporadaSchema,
    UpdateEpisodioSchema,
    UpdateTemporadaSchema,
    UpsertCalificacionSchema,
    UpsertVistaSchema,
)
from src.services.product_service import (
    CalificacionService,
    ContenidoService,
    DescargaService,
    EpisodioService,
    GeneroService,
    MediaJobService,
    MiListaService,
    ReporteService,
    TemporadaService,
    VistaService,
)
from src.services.auth_service import AuthService
from src.dtos import UpdateEpisodioDTO, UpdateTemporadaDTO
from src.services.storage_service import StorageService
from src.utils import (
    BadRequestError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
    create_access_token,
    decode_access_token,
)
from src.utils.pagination import PaginatedResponse


router = APIRouter(tags=["products"])

PLAN_MAX_QUALITY = {
    "basico": "FHD",
    "estandar": "QHD",
    "premium": "4K",
}


MEDIA_TOKEN_TTL_MINUTES = 10


def _create_media_token(
    current_user: Cuenta,
    resource_type: str,
    resource_id: int,
    quality: str | None,
    action: str,
) -> str:
    return create_access_token(
        {
            "sub": str(current_user.id),
            "scope": "media",
            "resource_type": resource_type,
            "resource_id": resource_id,
            "quality": quality,
            "action": action,
        },
        expires_delta=timedelta(minutes=MEDIA_TOKEN_TTL_MINUTES),
    )


def _verify_media_token(
    token: str,
    resource_type: str,
    resource_id: int,
    quality: str | None,
    action: str,
) -> None:
    payload = decode_access_token(token)
    if (
        payload.get("scope") != "media"
        or payload.get("resource_type") != resource_type
        or payload.get("resource_id") != resource_id
        or payload.get("quality") != quality
        or payload.get("action") != action
    ):
        raise UnauthorizedError("Token de media invalido")


def _download_url(
    resource_type: str,
    resource_id: int,
    token: str,
    quality: str | None,
) -> str:
    path = "contenidos" if resource_type == "contenido" else "episodios"
    return (
        f"/api/v1/{path}/{resource_id}/download"
        f"?token={quote(token)}"
        + (f"&quality={quote(quality)}" if quality else "")
    )


def _stream_storage_video(
    file_id: str,
    mime_type: str,
    request: Request,
    filename: str | None = None,
    as_attachment: bool = False,
) -> StreamingResponse:
    stream = StorageService().stream_file(
        object_key=file_id,
        range_header=request.headers.get("range"),
        fallback_mime_type=mime_type,
    )
    headers = dict(stream.headers)
    if as_attachment and filename:
        headers["Content-Disposition"] = _content_disposition(filename, mime_type)
        headers["Cache-Control"] = "private, no-store"
    return StreamingResponse(
        stream.chunks,
        status_code=stream.status_code,
        media_type=mime_type,
        headers=headers,
    )


def _hls_media_url_path(resource_type: str) -> str:
    return "contenidos" if resource_type == "contenido" else "episodios"


def _create_hls_token(current_user: Cuenta, resource_type: str, resource_id: int) -> str:
    return create_access_token(
        {
            "sub": str(current_user.id),
            "scope": "media",
            "resource_type": resource_type,
            "resource_id": resource_id,
            "quality": None,
            "action": "hls",
        },
        expires_delta=timedelta(minutes=settings.MEDIA_HLS_TOKEN_MINUTES),
    )


def _rewrite_playlist(
    text: str,
    resource_type: str,
    resource_id: int,
    base_dir: str,
    token: str,
) -> str:
    """Reescribe los URIs de un playlist HLS para que apunten a la API con el token firmado."""
    prefix = f"/api/v1/{_hls_media_url_path(resource_type)}/{resource_id}/hls"
    map_re = re.compile(r'^(#EXT-X-MAP:URI=")([^"]+)(".*)$')
    lines = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or "://" in stripped:
            lines.append(line)
            continue
        m = map_re.match(stripped)
        if m:
            resolved = posixpath.normpath(posixpath.join(base_dir, m.group(2)))
            if not resolved.startswith("..") and not resolved.startswith("/"):
                lines.append(f'{m.group(1)}{prefix}/{resolved}?token={quote(token)}{m.group(3)}')
                continue
            lines.append(line)
            continue
        if stripped.startswith("#"):
            lines.append(line)
            continue
        resolved = posixpath.normpath(posixpath.join(base_dir, stripped))
        if resolved.startswith("..") or resolved.startswith("/"):
            lines.append(line)
            continue
        lines.append(f"{prefix}/{resolved}?token={quote(token)}")
    return "\n".join(lines) + ("\n" if not text.endswith("\n") else "")


async def _stream_from_minio(presigned_url: str, cache_control: str, content_type: str) -> Response:
    """Fallback async de streaming para el path sin gateway.

    Solo se usa cuando HLS_USE_X_ACCEL_REDIRECT=false (modo dev).
    Hace GET con httpx.AsyncClient y streama el cuerpo en chunks de
    64 KB via StreamingResponse para no cargar todo el segmento en
    memoria. Mantiene Content-Type y Cache-Control del segmento.
    """
    timeout = httpx.Timeout(connect=10.0, read=30.0, write=10.0, pool=10.0)

    async def _iter_chunks():
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream("GET", presigned_url) as resp:
                if resp.status_code >= 400:
                    # Si MinIO devuelve 4xx/5xx, no tiene sentido streamear
                    # bytes parciales: dejamos que el cliente lo vea como
                    # el status code original.
                    return
                async for chunk in resp.aiter_bytes(chunk_size=64 * 1024):
                    yield chunk

    return StreamingResponse(
        _iter_chunks(),
        media_type=content_type,
        headers={"Cache-Control": cache_control},
    )


async def _serve_hls(db: Session, resource_type: str, resource_id: int, hls_path: str, token: str) -> Response:
    """Sirve playlists HLS (reescritas en la API) y segmentos (X-Accel-Redirect al gateway).

    Plan V3 Fase C: el gateway nginx es el unico que publica puertos y delega
    en MinIO via la location internal `/_minio/<bucket>/<object>`. Devolver
    X-Accel-Redirect saca a la API del data path para que aguante varios
    streams concurrentes.
    """
    _verify_media_token(token, resource_type, resource_id, None, "hls")
    # Path-traversal guard. posixpath.normpath colapsa los segmentos "..",
    # asi que unicamente aceptamos paths normalizados que:
    #  - son absolutos (empiezan con /)
    #  - no contienen segmentos vacios (//)
    #  - no tienen segmentos que digan ".." despues de normalizar
    #  - no empiezan con /.. tras normalizar
    # El rewrite de playlist (abajo) hace la misma verificacion como
    # defensa en profundidad, por si esta pasara.
    normalized = posixpath.normpath("/" + hls_path)
    if not normalized.startswith("/") or normalized.startswith("/..") or "//" in normalized:
        raise BadRequestError("Ruta HLS invalida")

    if resource_type == "episodio":
        target = EpisodioRepository(db).find_by_id(resource_id)
    else:
        target = ContenidoRepository(db).find_by_id(resource_id)
    if not target or not target.hls_storage_key:
        raise NotFoundError("HLS no disponible para este recurso")
    if not target.storage_folder_id:
        raise NotFoundError("Recurso invalido")

    object_key = f"{target.storage_folder_id.strip('/')}/hls/{hls_path}".strip("/")
    cache_control = f"private, max-age={settings.HLS_CACHE_MAX_AGE}"
    storage = StorageService()
    if hls_path.endswith(".m3u8"):
        text = storage.get_object_text(object_key)
        rewritten = _rewrite_playlist(
            text=text,
            resource_type=resource_type,
            resource_id=resource_id,
            base_dir=posixpath.dirname(hls_path),
            token=token,
        )
        return Response(
            content=rewritten,
            media_type="application/vnd.apple.mpegurl",
            headers={"Cache-Control": cache_control},
        )

    if settings.HLS_USE_X_ACCEL_REDIRECT:
        # El gateway hace la subrequest a `/_minio/<bucket>/<key>` (location
        # internal). X-Accel-Redirect NO preserva el query string de la
        # peticion original, asi que la firma del presigned URL se
        # perderia. Construimos la URL interna CON el query string del
        # presigned para que la subrequest llegue firmada a MinIO.
        presigned = storage.build_presigned_url(object_key, expires_in=600)
        # presigned es absoluta (http://minio:9000/...). Tomamos solo la
        # path + query (lo que viene despues del host:port).
        parsed = urlsplit(presigned)
        internal_url = f"/_minio{parsed.path}?{parsed.query}" if parsed.query else f"/_minio{parsed.path}"
        content_type, _ = mimetypes.guess_type(hls_path)
        if content_type is None:
            content_type = "video/mp4"
        return Response(
            status_code=200,
            headers={
                "X-Accel-Redirect": internal_url,
                "X-Accel-Buffering": "no",
                "Content-Type": content_type,
                "Cache-Control": cache_control,
            },
        )

    # Fallback sin gateway: streaming async desde MinIO via httpx.
    presigned = storage.build_presigned_url(object_key, expires_in=600)
    content_type, _ = mimetypes.guess_type(hls_path)
    if content_type is None:
        content_type = "video/mp4"
    return await _stream_from_minio(presigned, cache_control, content_type)


def _content_disposition(filename: str, mime_type: str) -> str:
    safe_name = re.sub(r"[^a-zA-Z0-9._ -]+", "", filename).strip() or "titoflix-video"
    safe_name = re.sub(r"\s+", "-", safe_name)
    extension = mimetypes.guess_extension(mime_type) or ".mp4"
    if not safe_name.lower().endswith(extension.lower()):
        safe_name = f"{safe_name}{extension}"
    encoded_name = quote(safe_name)
    return f"attachment; filename=\"{safe_name}\"; filename*=UTF-8''{encoded_name}"


def _validate_active_download(
    db: Session,
    current_user: Cuenta,
    perfil_id: int,
    descarga_id: int,
    contenido_id: int | None = None,
    episodio_id: int | None = None,
) -> None:
    profile = db.query(Perfil).filter(Perfil.id == perfil_id).first()
    if not profile or (profile.cuenta_id != current_user.id and not is_admin_user(current_user)):
        raise UnauthorizedError("Perfil no autorizado")

    descarga = db.query(Descarga).filter(Descarga.id == descarga_id).first()
    if (
        not descarga
        or descarga.perfil_id != profile.id
        or descarga.contenido_id != contenido_id
        or descarga.episodio_id != episodio_id
    ):
        raise UnauthorizedError("Descarga no autorizada")

    if descarga.eliminada or descarga.vence_en <= datetime.utcnow():
        raise ForbiddenError("La descarga no esta activa")


def _vista_dto_from_request(
    perfil_id: int,
    payload: UpsertVistaSchema,
    episodio_id: int | None = None,
    contenido_id: int | None = None,
) -> CreateVistaDTO:
    payload_data = payload.model_dump()
    payload_episodio_id = payload_data.pop("episodio_id")
    payload_contenido_id = payload_data.pop("contenido_id")
    episodio_id = episodio_id if episodio_id is not None else payload_episodio_id
    contenido_id = contenido_id if contenido_id is not None else payload_contenido_id
    return CreateVistaDTO(
        perfil_id=perfil_id,
        episodio_id=episodio_id,
        contenido_id=contenido_id,
        **payload_data,
    )


def _calificacion_dto_from_request(
    perfil_id: int,
    contenido_id: int,
    payload: UpsertCalificacionSchema,
) -> CreateCalificacionDTO:
    payload_data = payload.model_dump()
    return CreateCalificacionDTO(
        perfil_id=perfil_id,
        contenido_id=contenido_id,
        **payload_data,
    )


@router.post(
    "/generos",
    response_model=GeneroResponseDTO,
    status_code=status.HTTP_201_CREATED,
)
def create_genero(
    nombre: str,
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return GeneroService(db).create(nombre)


@router.get("/generos", response_model=list[GeneroResponseDTO])
def list_generos(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db)
):
    # Import pagination utility
    from src.utils.pagination import paginate_query
    
    # Get the base query
    query = GeneroService(db).list_all_query()
    
    # Apply pagination
    paginated_result = paginate_query(query, page, page_size)
    
    return paginated_result.items


@router.get("/generos/{genero_id}", response_model=GeneroResponseDTO)
def get_genero(genero_id: int, db: Session = Depends(get_db)):
    return GeneroService(db).get_by_id(genero_id)


@router.put("/generos/{genero_id}", response_model=GeneroResponseDTO)
def update_genero(
    genero_id: int,
    nombre: str,
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return GeneroService(db).update(genero_id, nombre)


@router.delete("/generos/{genero_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_genero(
    genero_id: int,
    admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    GeneroService(db).delete(genero_id)
    AuditLogRepository(db).record(
        action="genero.delete",
        target_type="genero",
        target_id=str(genero_id),
        cuenta_id=admin.id,
    )


@router.get("/media/jobs", response_model=list[MediaJobResponseDTO])
def list_media_jobs(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    # Import pagination utility
    from src.utils.pagination import paginate_query
    
    # Get the base query
    query = MediaJobService(db).list_recent_query(limit=page_size)
    
    # Apply pagination
    paginated_result = paginate_query(query, page, page_size)
    
    return paginated_result.items


@router.get("/media/jobs/{job_id}", response_model=MediaJobResponseDTO)
def get_media_job(
    job_id: str,
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return MediaJobService(db).get(job_id)


@router.post("/media/jobs/{job_id}/retry", response_model=MediaJobResponseDTO)
def retry_media_job(
    job_id: str,
    admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    job = MediaJobService(db).retry(job_id)
    AuditLogRepository(db).record(
        action="media_job.retry",
        target_type="media_job",
        target_id=job_id,
        cuenta_id=admin.id,
    )
    return job


@router.post(
    "/contenidos",
    response_model=ContenidoResponseDTO,
    status_code=status.HTTP_201_CREATED,
)
def create_contenido(
    titulo: str = Form(...),
    tipo: str = Form(...),
    anio: int = Form(...),
    clasificacion_edad: str = Form(...),
    descripcion: str | None = Form(default=None),
    generos_ids: list[int] = Form(...),
    portada: UploadFile | None = File(default=None),
    video: UploadFile | None = File(default=None),
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    dto = CreateContenidoDTO(
        titulo=titulo,
        tipo=tipo,
        anio=anio,
        descripcion=descripcion,
        clasificacion_edad=clasificacion_edad,
        generos_ids=generos_ids,
    )

    return ContenidoService(db).create_with_video(dto, video, portada)


@router.get("/contenidos", response_model=PaginatedResponse[ContenidoResponseDTO])
def search_contenidos(
    q: str | None = None,
    tipo: str | None = None,
    genero_id: int | None = None,
    genero: str | None = None,
    perfil_id: int | None = None,
    ordenar: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    from src.utils.pagination import paginate_query

    query = ContenidoService(db).search_query(
        q=q,
        tipo=tipo,
        genero_id=genero_id,
        genero=genero,
        perfil_id=perfil_id,
        ordenar=ordenar,
    )

    return paginate_query(query, page, page_size)


@router.get("/contenidos/top", response_model=PaginatedResponse[ContenidoResponseDTO])
def top_contenidos(
    genero: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db)
):
    from src.utils.pagination import paginate_query

    query = ContenidoService(db).top_query(genero=genero)

    return paginate_query(query, page, page_size)


@router.get("/contenidos/{contenido_id}", response_model=ContenidoResponseDTO)
def get_contenido(contenido_id: int, db: Session = Depends(get_db)):
    return ContenidoService(db).get_by_id(contenido_id)


@router.post("/contenidos/{contenido_id}/validar-publicacion")
def validar_publicacion_contenido(
    contenido_id: int,
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return ContenidoService(db).validate_catalog_ready(contenido_id)


@router.get("/contenidos/{contenido_id}/playback")
def get_contenido_playback(
    contenido_id: int,
    quality: str | None = None,
    perfil_id: int | None = None,
    current_user: Cuenta = Depends(get_current_user_from_swagger),
    db: Session = Depends(get_db),
):
    if perfil_id is not None:
        profile = db.query(Perfil).filter(Perfil.id == perfil_id).first()
        if not profile or (profile.cuenta_id != current_user.id and not is_admin_user(current_user)):
            raise UnauthorizedError("Perfil no autorizado")
    video = ContenidoService(db).get_video_source(
        contenido_id,
        quality,
        perfil_id=perfil_id,
        max_quality=PLAN_MAX_QUALITY.get(current_user.plan, "FHD"),
    )
    effective_quality = video.quality or quality
    token = _create_media_token(current_user, "contenido", contenido_id, effective_quality, "stream")
    response = {
        "stream_url": (
            f"/api/v1/contenidos/{contenido_id}/stream"
            f"?token={quote(token)}"
            + (f"&quality={quote(effective_quality)}" if effective_quality else "")
        ),
        "mime_type": video.mime_type,
    }
    if video.hls_storage_key:
        hls_token = _create_hls_token(current_user, "contenido", contenido_id)
        response["hls_url"] = (
            f"/api/v1/contenidos/{contenido_id}/hls/master.m3u8?token={quote(hls_token)}"
        )
    return response


@router.get("/contenidos/{contenido_id}/hls/{hls_path:path}")
async def stream_contenido_hls(
    contenido_id: int,
    hls_path: str,
    token: str,
    db: Session = Depends(get_db),
):
    return await _serve_hls(db, "contenido", contenido_id, hls_path, token)


@router.get("/contenidos/{contenido_id}/stream")
def stream_contenido_video(
    contenido_id: int,
    request: Request,
    token: str,
    quality: str | None = None,
    db: Session = Depends(get_db),
):
    _verify_media_token(token, "contenido", contenido_id, quality, "stream")
    video = ContenidoService(db).get_video_source(contenido_id, quality)
    return _stream_storage_video(video.file_id, video.mime_type, request)


@router.get("/contenidos/{contenido_id}/download")
def download_contenido_video(
    contenido_id: int,
    request: Request,
    perfil_id: int | None = None,
    descarga_id: int | None = None,
    token: str | None = None,
    quality: str | None = None,
    current_user: Cuenta | None = Depends(get_optional_current_user_from_swagger),
    db: Session = Depends(get_db),
):
    if token:
        _verify_media_token(token, "contenido", contenido_id, quality, "download")
    elif perfil_id is not None and descarga_id is not None and current_user is not None:
        _validate_active_download(
            db=db,
            current_user=current_user,
            perfil_id=perfil_id,
            descarga_id=descarga_id,
            contenido_id=contenido_id,
        )
    else:
        raise UnauthorizedError("Descarga no autorizada")
    video = ContenidoService(db).get_video_source(
        contenido_id,
        quality,
        max_quality=PLAN_MAX_QUALITY.get(current_user.plan, "FHD") if current_user else None,
    )
    return _stream_storage_video(
        video.file_id,
        video.mime_type,
        request,
        filename=video.filename,
        as_attachment=True,
    )


@router.get("/contenidos/{contenido_id}/download-ticket")
def get_contenido_download_ticket(
    contenido_id: int,
    perfil_id: int,
    descarga_id: int,
    quality: str | None = None,
    current_user: Cuenta = Depends(get_current_user_from_swagger),
    db: Session = Depends(get_db),
):
    _validate_active_download(
        db=db,
        current_user=current_user,
        perfil_id=perfil_id,
        descarga_id=descarga_id,
        contenido_id=contenido_id,
    )
    video = ContenidoService(db).get_video_source(
        contenido_id,
        quality,
        max_quality=PLAN_MAX_QUALITY.get(current_user.plan, "FHD"),
    )
    effective_quality = video.quality or quality
    token = _create_media_token(current_user, "contenido", contenido_id, effective_quality, "download")
    return {"download_url": _download_url("contenido", contenido_id, token, effective_quality)}


@router.put("/contenidos/{contenido_id}", response_model=ContenidoResponseDTO)
def update_contenido(
    contenido_id: int,
    titulo: str = Form(...),
    anio: int = Form(...),
    clasificacion_edad: str = Form(...),
    descripcion: str | None = Form(default=None),
    generos_ids: list[int] = Form(...),
    portada: UploadFile | None = File(default=None),
    video: UploadFile | None = File(default=None),
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    dto = UpdateContenidoDTO(
        titulo=titulo,
        anio=anio,
        descripcion=descripcion,
        clasificacion_edad=clasificacion_edad,
        generos_ids=generos_ids,
    )

    return ContenidoService(db).update_with_video(contenido_id, dto, video, portada)


@router.delete("/contenidos/{contenido_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_contenido(
    contenido_id: int,
    admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    ContenidoService(db).delete(contenido_id)
    AuditLogRepository(db).record(
        action="contenido.delete",
        target_type="contenido",
        target_id=str(contenido_id),
        cuenta_id=admin.id,
    )


@router.post(
    "/temporadas",
    response_model=TemporadaResponseDTO,
    status_code=status.HTTP_201_CREATED,
)
def create_temporada(
    payload: CreateTemporadaSchema,
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    dto = CreateTemporadaDTO(**payload.model_dump())

    return TemporadaService(db).create(dto)


@router.get("/contenidos/{contenido_id}/temporadas", response_model=list[TemporadaResponseDTO])
def list_temporadas(contenido_id: int, db: Session = Depends(get_db)):
    return TemporadaService(db).list_by_contenido(contenido_id)


@router.get("/temporadas/{temporada_id}", response_model=TemporadaResponseDTO)
def get_temporada(temporada_id: int, db: Session = Depends(get_db)):
    return TemporadaService(db).get_by_id(temporada_id)


@router.delete("/temporadas/{temporada_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_temporada(
    temporada_id: int,
    admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    TemporadaService(db).delete(temporada_id)
    AuditLogRepository(db).record(
        action="temporada.delete",
        target_type="temporada",
        target_id=str(temporada_id),
        cuenta_id=admin.id,
    )


@router.put("/temporadas/{temporada_id}", response_model=TemporadaResponseDTO)
def update_temporada(
    temporada_id: int,
    payload: UpdateTemporadaSchema,
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    dto = UpdateTemporadaDTO(**payload.model_dump(exclude_unset=True))
    return TemporadaService(db).update(temporada_id, dto)


@router.post(
    "/episodios",
    response_model=EpisodioResponseDTO,
    status_code=status.HTTP_201_CREATED,
)
def create_episodio(
    temporada_id: int = Form(...),
    numero: int = Form(...),
    titulo: str = Form(...),
    video: UploadFile = File(...),
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    dto = CreateEpisodioDTO(
        temporada_id=temporada_id,
        numero=numero,
        titulo=titulo,
    )

    return EpisodioService(db).create_with_video(dto, video)


@router.get("/temporadas/{temporada_id}/episodios", response_model=PaginatedResponse[EpisodioResponseDTO])
def list_episodios(
    temporada_id: int,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    from src.utils.pagination import paginate_query

    query = EpisodioService(db).query_by_temporada(temporada_id)
    return paginate_query(query, page, page_size)


@router.get("/episodios/{episodio_id}", response_model=EpisodioResponseDTO)
def get_episodio(episodio_id: int, db: Session = Depends(get_db)):
    return EpisodioService(db).get_by_id(episodio_id)


@router.get("/episodios/{episodio_id}/playback")
def get_episodio_playback(
    episodio_id: int,
    quality: str | None = None,
    perfil_id: int | None = None,
    current_user: Cuenta = Depends(get_current_user_from_swagger),
    db: Session = Depends(get_db),
):
    if perfil_id is not None:
        profile = db.query(Perfil).filter(Perfil.id == perfil_id).first()
        if not profile or (profile.cuenta_id != current_user.id and not is_admin_user(current_user)):
            raise UnauthorizedError("Perfil no autorizado")
    video = EpisodioService(db).get_video_source(
        episodio_id,
        quality,
        perfil_id=perfil_id,
        max_quality=PLAN_MAX_QUALITY.get(current_user.plan, "FHD"),
    )
    effective_quality = video.quality or quality
    token = _create_media_token(current_user, "episodio", episodio_id, effective_quality, "stream")
    response = {
        "stream_url": (
            f"/api/v1/episodios/{episodio_id}/stream"
            f"?token={quote(token)}"
            + (f"&quality={quote(effective_quality)}" if effective_quality else "")
        ),
        "mime_type": video.mime_type,
    }
    if video.hls_storage_key:
        hls_token = _create_hls_token(current_user, "episodio", episodio_id)
        response["hls_url"] = (
            f"/api/v1/episodios/{episodio_id}/hls/master.m3u8?token={quote(hls_token)}"
        )
    return response


@router.get("/episodios/{episodio_id}/hls/{hls_path:path}")
async def stream_episodio_hls(
    episodio_id: int,
    hls_path: str,
    token: str,
    db: Session = Depends(get_db),
):
    return await _serve_hls(db, "episodio", episodio_id, hls_path, token)


@router.get("/episodios/{episodio_id}/stream")
def stream_episodio_video(
    episodio_id: int,
    request: Request,
    token: str,
    quality: str | None = None,
    db: Session = Depends(get_db),
):
    _verify_media_token(token, "episodio", episodio_id, quality, "stream")
    video = EpisodioService(db).get_video_source(episodio_id, quality)
    return _stream_storage_video(video.file_id, video.mime_type, request)


@router.get("/episodios/{episodio_id}/download")
def download_episodio_video(
    episodio_id: int,
    request: Request,
    perfil_id: int | None = None,
    descarga_id: int | None = None,
    token: str | None = None,
    quality: str | None = None,
    current_user: Cuenta | None = Depends(get_optional_current_user_from_swagger),
    db: Session = Depends(get_db),
):
    if token:
        _verify_media_token(token, "episodio", episodio_id, quality, "download")
    elif perfil_id is not None and descarga_id is not None and current_user is not None:
        _validate_active_download(
            db=db,
            current_user=current_user,
            perfil_id=perfil_id,
            descarga_id=descarga_id,
            episodio_id=episodio_id,
        )
    else:
        raise UnauthorizedError("Descarga no autorizada")
    video = EpisodioService(db).get_video_source(
        episodio_id,
        quality,
        max_quality=PLAN_MAX_QUALITY.get(current_user.plan, "FHD") if current_user else None,
    )
    return _stream_storage_video(
        video.file_id,
        video.mime_type,
        request,
        filename=video.filename,
        as_attachment=True,
    )


@router.get("/episodios/{episodio_id}/download-ticket")
def get_episodio_download_ticket(
    episodio_id: int,
    perfil_id: int,
    descarga_id: int,
    quality: str | None = None,
    current_user: Cuenta = Depends(get_current_user_from_swagger),
    db: Session = Depends(get_db),
):
    _validate_active_download(
        db=db,
        current_user=current_user,
        perfil_id=perfil_id,
        descarga_id=descarga_id,
        episodio_id=episodio_id,
    )
    video = EpisodioService(db).get_video_source(
        episodio_id,
        quality,
        max_quality=PLAN_MAX_QUALITY.get(current_user.plan, "FHD"),
    )
    effective_quality = video.quality or quality
    token = _create_media_token(current_user, "episodio", episodio_id, effective_quality, "download")
    return {"download_url": _download_url("episodio", episodio_id, token, effective_quality)}


@router.delete("/episodios/{episodio_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_episodio(
    episodio_id: int,
    admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    EpisodioService(db).delete(episodio_id)
    AuditLogRepository(db).record(
        action="episodio.delete",
        target_type="episodio",
        target_id=str(episodio_id),
        cuenta_id=admin.id,
    )


@router.put("/episodios/{episodio_id}", response_model=EpisodioResponseDTO)
def update_episodio(
    episodio_id: int,
    numero: int = Form(...),
    titulo: str = Form(...),
    video: UploadFile | None = File(default=None),
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    dto = UpdateEpisodioDTO(numero=numero, titulo=titulo)
    return EpisodioService(db).update_with_video(episodio_id, dto, video)


@router.post(
    "/perfiles/{perfil_id}/vistas",
    response_model=VistaResponseDTO,
    status_code=status.HTTP_201_CREATED,
)
def create_vista_recurso(
    perfil_id: int,
    payload: UpsertVistaSchema,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    dto = _vista_dto_from_request(
        perfil_id=profile.id,
        payload=payload,
    )
    return VistaService(db).create_or_update(dto)


@router.get("/perfiles/{perfil_id}/vistas", response_model=list[VistaResponseDTO])
def list_vistas(
    perfil_id: int,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    return VistaService(db).list_by_perfil(profile.id)


@router.put(
    "/perfiles/{perfil_id}/vistas",
    response_model=VistaResponseDTO,
)
def update_vista_recurso(
    perfil_id: int,
    payload: UpsertVistaSchema,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    dto = _vista_dto_from_request(
        perfil_id=profile.id,
        payload=payload,
    )
    return VistaService(db).create_or_update(dto)


@router.delete(
    "/perfiles/{perfil_id}/vistas",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_vista_recurso(
    perfil_id: int,
    episodio_id: int | None = None,
    contenido_id: int | None = None,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    VistaService(db).delete(
        perfil_id=profile.id,
        episodio_id=episodio_id,
        contenido_id=contenido_id,
    )


@router.get("/perfiles/{perfil_id}/continuar", response_model=list[ContinuarViendoResponseDTO])
def continuar_viendo(
    perfil_id: int,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    return VistaService(db).continuar_viendo(profile.id)


@router.get("/perfiles/{perfil_id}/recomendaciones", response_model=list[ContenidoResponseDTO])
def recomendaciones(
    perfil_id: int,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    return ContenidoService(db).recommendations(profile.id)


@router.post("/perfiles/{perfil_id}/desbloquear", response_model=PerfilAuthResponseSchema)
def desbloquear_perfil(
    perfil_id: int,
    payload: PerfilAuthSchema,
    current_user: Cuenta = Depends(get_current_user_from_swagger),
    db: Session = Depends(get_db),
):
    dto = PerfilAuthDTO(**payload.model_dump())
    return AuthService(db).auth_perfil(current_user.id, perfil_id, dto)


@router.post("/perfiles/{perfil_id}/mi-lista", response_model=list[ContenidoResponseDTO])
def add_to_mi_lista(
    perfil_id: int,
    payload: AddMiListaSchema | None = None,
    contenido_id: int | None = Query(default=None),
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    target_contenido_id = payload.contenido_id if payload else contenido_id
    if target_contenido_id is None:
        raise BadRequestError("contenido_id es requerido")
    return MiListaService(db).add(profile.id, target_contenido_id)


@router.get("/perfiles/{perfil_id}/mi-lista", response_model=list[ContenidoResponseDTO])
def get_mi_lista(
    perfil_id: int,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    return MiListaService(db).list(profile.id)


@router.delete("/perfiles/{perfil_id}/mi-lista/{contenido_id}", response_model=list[ContenidoResponseDTO])
def remove_from_mi_lista(
    perfil_id: int,
    contenido_id: int,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    return MiListaService(db).remove(profile.id, contenido_id)


@router.post(
    "/perfiles/{perfil_id}/descargas",
    response_model=DescargaResponseDTO,
    status_code=status.HTTP_201_CREATED,
)
def create_descarga(
    perfil_id: int,
    payload: CreateDescargaSchema,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    dto = CreateDescargaDTO(perfil_id=profile.id, **payload.model_dump())
    return DescargaService(db).create(dto)


@router.get("/perfiles/{perfil_id}/descargas", response_model=list[DescargaResponseDTO])
def list_descargas(
    perfil_id: int,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    return DescargaService(db).list(profile.id)


@router.delete("/perfiles/{perfil_id}/descargas/{descarga_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_descarga(
    perfil_id: int,
    descarga_id: int,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    DescargaService(db).delete(profile.id, descarga_id)


@router.get("/reportes/visualizacion", response_model=ReporteVisualizacionDTO)
def reporte_visualizacion(
    anio: int,
    mes: int,
    _admin: Cuenta = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return ReporteService(db).visualizacion(anio=anio, mes=mes)


@router.post(
    "/perfiles/{perfil_id}/calificaciones/{contenido_id}",
    response_model=CalificacionResponseDTO,
    status_code=status.HTTP_201_CREATED,
)
def create_calificacion(
    perfil_id: int,
    contenido_id: int,
    payload: UpsertCalificacionSchema,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    dto = _calificacion_dto_from_request(profile.id, contenido_id, payload)
    return CalificacionService(db).create_or_update(dto)


@router.get(
    "/perfiles/{perfil_id}/calificaciones/{contenido_id}",
    response_model=CalificacionResponseDTO,
)
def get_calificacion(
    perfil_id: int,
    contenido_id: int,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    return CalificacionService(db).get(profile.id, contenido_id)


@router.put(
    "/perfiles/{perfil_id}/calificaciones/{contenido_id}",
    response_model=CalificacionResponseDTO,
)
def update_calificacion(
    perfil_id: int,
    contenido_id: int,
    payload: UpsertCalificacionSchema,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    dto = _calificacion_dto_from_request(profile.id, contenido_id, payload)
    return CalificacionService(db).create_or_update(dto)


@router.delete(
    "/perfiles/{perfil_id}/calificaciones/{contenido_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_calificacion(
    perfil_id: int,
    contenido_id: int,
    profile: Perfil = Depends(get_owned_profile),
    db: Session = Depends(get_db),
):
    CalificacionService(db).delete(profile.id, contenido_id)
