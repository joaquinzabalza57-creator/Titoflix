# AGENTS.md — Titoflix

Instrucciones para agentes de IA que trabajan en este repositorio. Léelas completas antes de tocar código. Los `AGENTS.md` de carpeta (`frontend/AGENTS.md`, `backend/AGENTS.md`) complementan esto, no lo reemplazan.

## Proyecto

Aplicación de streaming tipo Netflix, privada y personal. Frontend Next.js, backend FastAPI, PostgreSQL, MinIO (S3 compatible) para media, FFmpeg para transcodificación. Corre con Docker Compose en una laptop Windows (Docker Desktop + WSL2); hay un túnel Cloudflare opcional.

Estado real importante: existe trabajo V2 **sin commitear** en la rama `upgrade` (auth con refresh tokens, sesiones, verificación de email, Alembic, worker, gateway nginx, mailpit). Los `README.md` raíz y de backend describen el comportamiento anterior y están desactualizados. **El código es la fuente de verdad**, no la documentación. Consultá `docs/PLAN_V3.md` para el plan de mejora vigente.

## Arquitectura

- `frontend/` — Next.js 16 (App Router). Proxyea `/api/v1/*` al backend vía `next.config.ts` (`rewrites`).
- `backend/` — FastAPI con capas: routers → services → repositories → models. Schemas Pydantic, DTOs, mappers. Migraciones con Alembic.
- `docker-compose.yml` — servicios: `postgres`, `redis`, `minio` (+`minio-init`), `backend`, `worker` (Dramatiq), `frontend`, `gateway` (nginx), `mailpit`.
- `gateway/nginx.conf` — único servicio que publica puertos (`3000:80`); proxyea `/api/v1/` al backend y el resto al frontend. MinIO, Postgres y Redis quedan internos.
- `scripts/` — PowerShell: `ensure-env.ps1`, `update-from-git.ps1`, `auto-update.ps1`, `set-cloudflare-token.ps1`.
- `manager.bat` — menú Windows para levantar servicios, logs, backup y crear admin.
- `docs/` — `modelo-datos.md` (esquema), `V2_OPERATIONS.md`, `PLAN_V3.md`.

## Stack tecnológico

- Frontend: Next.js 16.2, React 19, TypeScript (`strict`), Tailwind v4, lucide-react, hls.js.
- Backend: FastAPI 0.115, SQLAlchemy 2, Pydantic v2, Alembic, python-jose (JWT), passlib+bcrypt, Dramatiq + Redis, boto3 (MinIO/S3), FFmpeg/ffprobe.
- Datos: PostgreSQL 16, Redis 7, MinIO.
- **Sin suite de tests. Sin CI. Sin Vercel.** Deployment = Docker local + túnel opcional.

## Estructura de carpetas importante

- `frontend/app/` — páginas: `/login`, `/admin`, `/reproducir`, `/perfiles(+/crear)`, `(browse)/inicio`, `buscar`, `mi-lista`, `peliculas`, `series`, `contenido/[id]`.
- `frontend/components/` — componentes de UI.
- `frontend/lib/` — `api.ts` (única capa de fetch), `auth-context.tsx` (estado de sesión), `types.ts`.
- `backend/src/routers/` — `auth_router.py`, `user_router.py` (/cuentas), `product_router.py` (/generos, /contenidos, /temporadas, /episodios, /perfiles, /reportes), `asset_router.py`.
- `backend/src/services/` — auth, user, product, storage (MinIO), video_processing (FFmpeg), email.
- `backend/src/db/models/` — `user_model.py` (Cuenta, Perfil, UserSession, EmailToken), `product_model.py` (Genero, Contenido, Temporada, Episodio, VideoVariant, Vista, Calificacion, Descarga).
- `backend/alembic/versions/` — migraciones (una sola, baseline).

## Cómo ejecutar el proyecto

- Levantar todo: `docker compose up -d --build` (o `manager.bat`, opción 1). Requiere Docker Desktop encendido y `.env` creado (`scripts/ensure-env.ps1` lo genera desde `.env.example` y crea un `JWT_SECRET`).
- Verificar backend dentro del contenedor: `docker compose exec backend python -m compileall src`.
- Crear/actualizar admin: `docker compose exec backend python -m src.scripts.bootstrap_admin --email <email> --password <password>` (password de 12+ caracteres).
- Sin Docker (frontend): `cd frontend && npm install && npm run dev` (necesita backend y `.env`). Sin Docker (backend): venv + `pip install -r requirements.txt` + `uvicorn src.app:app --reload --host 0.0.0.0 --port 8000`.
- URLs locales: app `http://localhost:3000`, Swagger `http://localhost:8000/docs`, health `http://localhost:8000/health`, Mailpit `http://localhost:8025`.
- Subida de videos grandes: los uploads **no deben pasar por Cloudflare** (límite 100 MB); el código ya contempla endpoint directo / localhost.

## Cómo ejecutar tests

No existe suite de tests automatizados ni framework (no hay pytest, jest, vitest ni playwright configurados). No inventes comandos de test. La verificación se hace con lint/typecheck/build (abajo) y revisión manual del flujo afectado. Si una tarea requiere crear tests, proponelo como parte de la tarea (🟡 si cambia dependencias).

## Lint / typecheck / build

- Frontend: `npm run lint` (eslint, config en `eslint.config.mjs`), `npx tsc --noEmit` (typecheck), `npm run build` (build de producción).
- Backend: no hay lint/typecheck configurado. Solo `python -m compileall src` valida sintaxis. (Hay carpetas `.ruff_cache`/`.mypy_cache` en `.gitignore`, pero ruff/mypy **no están instalados**.)
- Scripts PowerShell: no hay linter; revisarlos manualmente.

## Convenciones de código

- Nombres de dominio en español (Cuenta, Perfil, Contenido, Episodio, Descarga, contenido_id, perfil_id). El backend está comentado en español; el frontend tiene poco comentario.
- Backend: capas estrictas — los routers no tocan la base de datos, no repiten lógica de servicio; usar repositories para queries y schemas Pydantic para validación de entrada/salida.
- Frontend: TODO fetch pasa por `lib/api.ts` (`apiRequest`); el estado de sesión vive en `lib/auth-context.tsx`; componentes interactivos con `"use client"`; estilos con clases Tailwind.
- No agregues dependencias nuevas sin confirmación. No agregues comentarios salvo que el código circundante los tenga (en backend son habituales).

## Convenciones de Git

- Antes de empezar: `git status` y verificar la rama actual.
- Hoy la rama es `upgrade` y hay **cambios locales que no creaste** (trabajo V2 sin commitear). NO los borres, revertas ni sobrescribas; trabajá alrededor. Si interfieren con la tarea, avisá antes de tocarlos.
- No hagas commit salvo pedido explícito. No hagas push, force push, reset destructivo ni reescribas historia.
- `scripts/update-from-git.ps1` y `auto-update.ps1` (auto-deploy) hacen `git pull` y rebuild solo si el árbol está limpio: si dejás archivos sin commitear podés bloquear la actualización del stack. Avisá si ocurre.

## Reglas para modificar archivos

- Hacer el cambio mínimo necesario y no tocar partes no relacionadas.
- Mantener las convenciones de la carpeta (ver `frontend/AGENTS.md` y `backend/AGENTS.md`).
- No reescribir archivos grandes enteros; preferir cambios localizados.
- No eliminar archivos sin revisar si están referenciados (hay componentes legacy sin uso en frontend; su borrado es 🟡).

## Procedimiento para implementar features

1. **Understand**: entender qué se pide, ubicar archivos relevantes, revisar código relacionado.
2. **Plan**: explicar brevemente qué se va a cambiar e identificar riesgos. Pedir confirmación si entra en 🟡 o 🔴.
3. **Implement**: cambio mínimo, respetando convenciones y capas existentes.
4. **Verify**: `npm run lint`, `npx tsc --noEmit` / `npm run build` (frontend) o `compileall` (backend); verificar el flujo afectado levantando la app local.
5. **Report**: qué cambió, archivos modificados, verificaciones ejecutadas, errores restantes, y qué requiere revisión humana.

## Procedimiento para corregir bugs

1. Diagnosticar la causa en el código/configuración existente.
2. Corregir si es una corrección normal y segura (🟢).
3. Re-ejecutar las verificaciones.
4. Si la solución requiere una decisión arquitectónica o sensible (auth, esquema, streaming, infra), detenerse y preguntar.
5. No ocultar errores para que "pasen" las verificaciones (no silenciar excepciones sin justificación).

## Verificación antes de considerar terminada una tarea

- Frontend: `npm run lint` y `npx tsc --noEmit` (o `npm run build` si aplica) sin errores nuevos.
- Backend: `docker compose exec backend python -m compileall src` sin errores.
- El flujo afectado funciona en la app local (levantar con Docker si hace falta).
- Ningún secreto quedó en código, logs o commits. No hay archivos basura sin commitear que bloqueen el auto-update.

## Reglas de seguridad

- Nunca leer, modificar ni exponer `.env` (raíz ni `backend/.env`) con valores reales; están en `.gitignore`.
- No exponer `JWT_SECRET`, credenciales de MinIO/Postgres, `CLOUDFLARE_TUNNEL_TOKEN` ni credenciales SMTP en código, logs, commits ni documentación.
- No inventar credenciales. No documentar credenciales por defecto como válidas (el admin por defecto está en proceso de eliminación; el camino es `bootstrap_admin.py`).
- Auth, sesiones, refresh, PIN y restricciones de plan son áreas sensibles: cualquier cambio es 🟡 como mínimo.
- No desactivar ni debilitar mecanismos de seguridad existentes (verificación de email, validación de planes, protección infantil, tokens de media).

## Reglas de deployment

- El "deployment" de este proyecto es el stack Docker local. No hay Vercel ni producción remota.
- Preparar builds y verificar localmente: OK (🟢). Actualizar el stack de "producción" o hacer deploy: NO sin autorización explícita.
- El túnel Cloudflare (`manager.bat` opción 10, `scripts/set-cloudflare-token.ps1`, variable `CLOUDFLARE_TUNNEL_TOKEN`) solo se activa con tu autorización.
- `scripts/auto-update.ps1` actualiza el stack automáticamente desde Git; no lo modifiques ni lo uses sin entender que despliega en el host.

## Niveles de autonomía

### 🟢 AUTÓNOMO — sin preguntar
Crear/modificar componentes, estilos, corrección de bugs normales, endpoints normales, lógica de negocio no sensible, crear tests (si existiera infraestructura), ejecutar lint/typecheck/build, refactors localizados, mejoras de documentación, inspeccionar logs, levantar el stack local y verificar la app.

### 🟡 CONFIRMACIÓN RECOMENDADA — explicar el plan y esperar OK
Cambios importantes de arquitectura, migraciones o cambios de esquema de base de datos, cambios de autenticación/autorización, cambios importantes en APIs existentes, agregar dependencias, modificar configuración de deployment/infraestructura (compose, gateway, nginx, scripts), cambiar variables de entorno o `.env.example` de forma estructural, eliminar archivos potencialmente importantes, refactors grandes, cambiar comportamiento de seguridad.

### 🔴 PROHIBIDO — NUNCA sin autorización explícita
Leer/modificar/exponer secretos, modificar `.env` con valores reales, inventar credenciales, exponer API keys/tokens/passwords, eliminar datos de producción, operaciones destructivas sobre la base de datos (DROP/TRUNCATE/DELETE masivos), borrar el repositorio, force push, reescribir historia de Git, cambiar credenciales, desactivar mecanismos de seguridad, eliminar autenticación/protecciones existentes, hacer deployment de producción.

## Cuándo detenerse y pedir confirmación

- Ante cualquier acción 🔴 y ante cualquier acción 🟡 no acordada previamente.
- Cuando la tarea requiera tocar el trabajo V2 sin commitear o modificar auth/streaming/infra.
- Cuando haga falta acceso a secretos o datos reales de producción.
- Cuando un cambio pedido sea ambiguo y asumir el camino incorrecto tenga consecuencias (preferir preguntar a asumir).

## Operación, backup y observabilidad (Fase F)

### Healthchecks
- Servicios con healthchecks definidos en docker-compose.yml:
  - Postgres: `pg_isready -U postgres -d titoflix` (cada 5s)
  - Redis, MinIO, backend, worker, frontend, gateway, mailpit: verificar manualmente o agregar healthchecks
- Health endpoint del backend: `GET /health` devuelve `{"status": "ok"}`
- Para healthchecks comprehensivos, considere extender el endpoint `/health` para verificar dependencias

### Backup procedures
- PostgreSQL: usar `pg_dump` para crear backups
- MinIO: espejar datos a segundo disco o ubicación de backup
- Scripts de backup: crear en `scripts/` directory siguiendo patrón de los existentes
- Retención: definir política de retención (ej: 7 días diarios, 4 semanas semanales, 12 meses mensuales)
- Restauración: probar en entorno limpio periódicamente

### Log rotation
- Docker maneja rotación de logs por defecto (10MB por archivo, máximo 10 archivos)
- Configurar drivers de logging en docker-compose.yml si se necesita retención específica
- Aplicaciones individuales (backend, frontend) deben manejar su propio logging interno

### Alertas
- Disco: monitorear uso de volumenes Docker (especialmente para MinIO y PostgreSQL)
- Jobs fallidos: monitorear tabla `media_jobs` para trabajos en estado `FAILED`
- Recursos: usar `docker stats` para monitorear CPU/Memoria/IO de contenedores
- Considerar agregar métricas personalizadas al backend para alertas de negocio

### Recovery procedures
- Después de reiniciar contenedores: verificar que todos los servicios estén saludables
- Verificar conexiones entre servicios (backend→Postgres, backend→Redis, backend→MinIO)
- Chequear que los workers estén procesando jobs correctamente
- Validar que los healthchecks pasen para todos los servicios