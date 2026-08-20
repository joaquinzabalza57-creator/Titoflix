# AGENTS.md — Titoflix Backend

Complementa el `AGENTS.md` raíz. Aplica a todo lo que esté dentro de `backend/`.

## Stack y arquitectura

- FastAPI 0.115, SQLAlchemy 2, Pydantic v2 (`pydantic-settings`), Alembic, python-jose (JWT), passlib+bcrypt, Dramatiq + Redis, boto3 (MinIO/S3), FFmpeg/ffprobe.
- **Capas estrictas** en `src/`: `routers/` (HTTP) → `services/` (lógica) → `repositories/` (queries) → `models/`. Los routers no tocan la base de datos ni repiten lógica.
- Validación de entrada/salida con Schemas Pydantic (`schemas/`), transformación con `dtos/` y `mappers/`.
- `app.py`: instancia FastAPI, CORS, registra routers y el handler de errores; el `startup` solo valida settings (`validate_runtime_settings`).
- `main.py`: entrypoint de uvicorn (reload solo en `development`).
- `workers.py`: broker Dramatiq con Redis; hoy solo tiene un actor de prueba (`health_job`).

## Base de datos y migraciones

- `db/connection.py`: engine, `Base`, `get_db`, y helpers de esquema (`reset_database`, `drop_tables`). **No llamar `create_all`/`ALTER TABLE` en runtime**: el esquema lo maneja Alembic.
- Migraciones en `alembic/versions/` (hay una sola, baseline, que hace `create_all` + backfill de `role`/`email_verified`). El `Dockerfile` ejecuta `alembic upgrade head` al arrancar.
- Cualquier cambio de esquema debe ser una **migración Alembic nueva** y requiere confirmación previa (🟡).
- Modelos: `db/models/user_model.py` (Cuenta, Perfil, UserSession, EmailToken), `db/models/product_model.py` (Genero, Contenido, Temporada, Episodio, VideoVariant, Vista, Calificacion, Descarga, tablas N:M).

## Rutas principales

- `routers/auth_router.py` — login, admin-login, me, refresh (cookie), logout/logout-all, sessions, verify-email, resend-verification, forgot-password, reset-password.
- `routers/user_router.py` — `/cuentas` (CRUD, admin, pin). Admin principal = `ROOT_ADMIN_ID = 1` en este archivo.
- `routers/product_router.py` — `/generos`, `/contenidos`, `/temporadas`, `/episodios`, `/perfiles/*` (vistas, continuar, mi-lista, calificaciones, descargas, desbloquear, recomendaciones), `/reportes`.
- `routers/asset_router.py` — `/assets/{asset_path}` (portadas, miniaturas, avatars desde MinIO).

## Autenticación y autorización

- Access token JWT (HS256, 15 min) en header `Authorization: Bearer`; refresh token rotatorio en cookie HttpOnly (`titoflix_refresh`, `SameSite=Lax`), con sesiones guardadas en `UserSession` (hash sha256).
- El frontend todavía manda el access token desde `localStorage` (transición V2 en curso). **No debilitar** verificación de email, sesiones, PIN ni restricciones de plan.
- Media: `/playback` genera token temporal (TTL ~10 min) con recurso/calidad; `/stream` lo valida y responde con soporte `Range` (MP4 desde MinIO).
- Planes: `basico` ≤ FHD, `estandar` ≤ QHD, `premium` ≤ 4K; perfiles `es_infantil` solo acceden a contenido ATP. Cualquier cambio en esto es 🟡.

## Servicios clave

- `services/storage_service.py` — MinIO: subida/lectura/borrado, streaming con `Range` (`206`).
- `services/video_processing_service.py` — FFmpeg **síncrono dentro de la request** (genera variantes FHD/QHD/4K y miniaturas). Hoy no hay pipeline asíncrono real; no asumir que existe cola de transcodificación.
- `services/email_service.py` — SMTP (Mailpit en dev) para verificación/reset.
- `scripts/bootstrap_admin.py` — crea/actualiza admin con `--email`/`--password` (12+ chars). Es el camino oficial para admins; no hardcodear credenciales.

## Errores

- Levantar `AppError` (mensaje en español, user-friendly); `middlewares/error_middleware.py` lo convierte en la respuesta adecuada.
- No silenciar excepciones sin justificación; no exponer detalles internos en mensajes de error.

## Seguridad

- Config en `config/env.py` (pydantic-settings, lee `backend/.env`). `validate_runtime_settings()` exige `JWT_SECRET` no-default y `COOKIE_SECURE=true` fuera de `development`.
- Nunca leer ni exponer `.env`, `JWT_SECRET`, credenciales S3/MinIO/Postgres/SMTP. No documentar credenciales por defecto como válidas.

## Comandos

- Sin Docker: `python -m venv .venv` + `pip install -r requirements.txt` + `uvicorn src.app:app --reload --host 0.0.0.0 --port 8000`.
- Validar sintaxis: `python -m compileall src`.
- Migraciones: `alembic upgrade head` / `alembic revision --autogenerate`.
- Worker: `dramatiq src.workers --processes 1 --threads 1`.
- **No hay pytest/ruff/mypy instalados**; no usar esos comandos. No hay suite de tests: si una tarea requiere tests, proponer pytest como parte de la tarea (🟡).