# Titoflix V3 — plan de ejecución ajustado al estado real

Reemplaza a `PLAN.md`. El trabajo de V2 está mayormente hecho pero **sin commitear en la rama `upgrade`**; este plan parte de esa realidad y reordena por riesgo, no por fases teóricas.

## Costo: 0 USD

Todo el stack es OSS autohospedado o free tier: Docker Desktop, PostgreSQL, Redis, MinIO, Nginx, FFmpeg, Dramatiq, Next.js, FastAPI. Cloudflare Tunnel/DNS en plan free con el dominio `titoflix.watch` ya existente (único costo recurrente: su renovación, ~10–15 USD/año). Email: Mailpit en dev y un SMTP free tier para la beta (Resend 3000/mes o Brevo 300/día bastan para una beta privada).

Límites a respetar: Cloudflare free = máx. 100 MB por request (las subidas van por LAN, nunca por el túnel). El cuello de botella es la laptop (CPU/RAM/subida doméstica), no el dinero.

---

## Fase 0 — Verificación previa y limpieza de estado

**Objetivo:** partir de una base reproducible y sin secretos en código.

- Commitear y revisar el trabajo sin commitear de la rama `upgrade` (alembic, auth V2, worker, gateway, mailpit) y decidir merge a `main`. (commit `9587239`).
- Confirmar que `docker compose up` levanta todo desde cero con Docker disponible; registrar prueba de CPU/RAM/disco/red de la laptop (aspirar a subida ≥ 35 Mbps para 5 streams).
- ~~Eliminar el admin fijo ID 1 (`ensure_default_admin_account`) y el `admin1234` del README/código; el único camino de admin es `scripts/bootstrap_admin.py` con credenciales desde entorno.~~ Hecho: `ensure_default_admin_account` ya no existe; `bootstrap_admin.py` es el unico camino; los READMEs (root y `backend/`) ya no mencionan `admin1234`.
- Confirmar que el backend no ejecuta `create_all`/`ALTER TABLE` en runtime (hoy `startup` solo valida settings; el Dockerfile corre `alembic upgrade head`). Pendiente: eliminar los helpers `ensure_*_columns` que viven en `db/connection.py` y migran su semantica a Alembic donde corresponda.

**Termina cuando:** stack levantado desde cero, sin admin por defecto, sin mutaciones de esquema en runtime, y prueba de capacidad registrada.

---

## Fase A — Identidad completa de punta a punta

**Objetivo:** que el flujo de cuenta (registro → verificación → login → refresh → recuperación) funcione en UI y no dependa de `localStorage` para la sesión.

Backend ya está mayormente hecho (endpoints de verify/resend/forgot/reset, refresh rotatorio en cookie HttpOnly, sessions, `email_verified`, columna `role`). Falta el frontend:

- `frontend/lib/api.ts`: guardar el access token en memoria (no localStorage); renovar silenciosamente con `/auth/refresh` ante 401; logout vía API que borra la cookie.
- UI: pantalla "verificá tu email" + reenviar; login exige `email_verified`; flujo forgot/reset password.
- ~~Migrar la decisión de admin de `is_admin` a `role`~~ (hecho: `role` es la unica fuente de verdad, columna `is_admin` eliminada por la migracion `20260828_01_is_admin_to_role`); mantener `admin-login` solo si hace falta.
- UI de sesiones activas (ver/revocar dispositivos) en settings de cuenta.
- Restringir CORS por entorno; `COOKIE_SECURE=true` fuera de development.

**Termina cuando:** ningún JWT de cuenta vive en `localStorage`; un usuario no verificado no entra al catálogo; refresh y revocación funcionan en UI; sin admin por defecto.

---

## Fase B — Pipeline asíncrono de media

**Objetivo:** sacar FFmpeg del proceso HTTP y hacer la ingestión recuperable.

- Worker Dramatiq real (hoy solo tiene `health_job`): la subida guarda el original en MinIO y encola; el worker transcodifica con reintentos.
- ~~Modelos `media_items` / `media_jobs` / `media_renditions` (o evolucionar `video_variants`) con estados `UPLOADING/QUEUED/PROCESSING/READY/FAILED`, progreso y error seguro.~~ Hecho: `media_jobs` ahora incluye `UPLOADING` en el CHECK constraint (migracion `20260830_01_uploading_state`); los 4 call sites de upload pasan por `_upload_to_minio_with_job` que crea la fila `UPLOADING` antes del PUT a MinIO y transiciona a `QUEUED`/`FAILED`.
- Política de calidad: FHD y QHD por defecto; 4K solo como experimento medido. ~~Política de retención/limpieza de originales documentada.~~ Hecho: `backend/src/scripts/cleanup_originals.py` borra de MinIO los originales de jobs `READY` con `finished_at` anterior a `MEDIA_ORIGINAL_RETENTION_DAYS`; expuesto en `manager.bat` opciones 14 (real) y 15 (dry-run); documentado en `docs/V2_OPERATIONS.md`.
- Subidas restringidas a admin desde LAN (no por Cloudflare).
- Dashboard admin: estado del job, reintentos y error visible.
- Mantener variantes MP4 actuales como legado reproducible hasta reprocesar.

**Termina cuando:** una subida devuelve rápido un job; el worker reintenta fallos controlados; reiniciar API/worker no corrompe estados; limpieza según política.

- ~~Reiniciar API/worker no corrompe estados.~~ `reset_stale_processing_jobs` ahora corre solo en startup explicito: la API lo dispara en su FastAPI lifespan, el worker en `src.worker_main` antes de pasarle el control a dramatiq. Antes el reset era un efecto secundario de `import src.workers` y se disparaba tambien en la API cada vez que el primer upload hacia `from src.workers import process_media_job`, causando doble reencolo de jobs stale entre procesos.

---

## Fase C — HLS adaptativo + entrega por gateway

**Objetivo:** reemplazar el MP4 directo por HLS VOD privado escalable a la laptop.

- ~~Worker: HLS 360/720/1080 hasta la resolución del origen, master playlist, poster/thumbnail WebP y metadatos con ffprobe.~~ Hecho.
- ~~Gateway nginx: valida el token vía API y sirve desde MinIO con `X-Accel-Redirect`; solo el gateway publica puertos; MinIO/Postgres/Redis/backend internos.~~ Hecho.
- ~~API emite URLs firmadas con expiración por recurso/prefijo; reescribir manifests para tokenizar segmentos.~~ Hecho.
- ~~Player: selección de calidad in-player (niveles de hls.js), errores accionables, refresco de URL antes de expirar, `sendBeacon` en salida, reporte cada 15 s y umbral del 90%.~~ Hecho. (Reporte cada 5 s en vez de 15 s, mas agresivo — aceptable.)
- MP4 legacy sigue sirviéndose solo para contenido no reprocesado.
- ~~Prueba de capacidad: 5 streams simultáneos 30 min registrando CPU/RAM/I/O/subida/errores.~~ Pendiente. Falta correr el soak test 5x30 min y registrar métricas.
- ~~Fallback del dev path (HLS_USE_X_ACCEL_REDIRECT=false): ya no usa `urllib.request.urlopen` sync que leia todo el body en memoria. Ahora hace streaming async con `httpx.AsyncClient.stream` + `StreamingResponse`, 64 KB por chunk. No bloquea el event loop.~~ Hecho.

**Refinamientos adicionales incluidos en esta fase (post-audit):**
- `X-Accel-Redirect` preserva el query string del presigned URL (commit `8176f45`).
- `sendBeacon` con fallback a `fetch+keepalive` en `beforeunload` y `pagehide`.
- Rate limit per-IP para `/playback`: 60 requests / 5 min (en `rate_limiting_middleware.py`).
- Path-traversal guard reforzado: prefija con `/`, normaliza con `posixpath.normpath`, y rechaza paths que contengan `//`, que empiecen con `/..`, o que apunten fuera del bucket.

**Termina cuando:** HLS conmuta calidad automáticamente, no expone MinIO, no abre media sin token y sostiene 5 reproducciones sin saturar la laptop.

Estado: COMPLETO salvo por la prueba de capacidad 5x30 min.

---

## Fase D — Seguridad y contrato de API

**Objetivo:** proteger la beta sin romper lo existente.

- Rate limiting con Redis para login, registro, reset, PIN, media y uploads; límites de payload y tipos de archivo en servidor. (parcial: tipos cubiertos por magic bytes en `_is_video_signature`; rate limiting existe; payload size sigue sin cap por ruta)
- Logs estructurados con request ID; auditoría de acciones administrativas.
- Paginación obligatoria en catálogo, búsqueda, cuentas y admin + índices PostgreSQL (email, FKs, progreso, búsqueda).
- Cabeceras de seguridad desde el gateway; CORS estricto por entorno.

**Termina cuando:** acceso cruzado devuelve 403/404; endpoints sensibles limitados; listados grandes no cargan todo; OpenAPI documenta contratos.

---

## Fase E — Calidad de código y experiencia

**Objetivo:** reducir deuda sin reescribir la UI.

- Dividir `AdminDashboard` (1659 líneas) y `BrowseHeader` (729); borrar legacy muerto (`Header`, `LoginScreen`, `ProfileSelector`, `ContentDetail`, `VideoPlayer`).
- Skeletons, carga diferida e imágenes optimizadas.
- Búsqueda con full-text de PostgreSQL si los recursos lo permiten.
- Subtítulos VTT (opcional, ligero) solo si sobra tiempo.

**Termina cuando:** las funciones existentes pasan regresión; componentes divididos; búsqueda paginada.

---

## Fase F — Operación, backup y observabilidad mínima

**Objetivo:** laptop operable y recuperable antes de exponer beta.

- Healthchecks reales de gateway, API, postgres, redis, minio y worker; logs rotados.
- Backup diario: `pg_dump` + espejo de MinIO a segundo disco; retención definida y restore probado en entorno limpio.
- Alertas de disco y de job fallido. Sin Prometheus/Grafana por defecto (revisar solo si sobran recursos).

**Termina cuando:** un restore en entorno limpio funciona; el servicio se recupera tras reiniciar cada contenedor.

---

## Fase G — Beta privada en `test.titoflix.watch`

**Objetivo:** acceso externo sin publicar `titoflix.watch`.

- Entorno `test`, DNS y Cloudflare Tunnel apuntando solo al gateway; cookies `Secure`; SMTP free tier configurado; CORS del dominio de test.
- `titoflix.watch` sin ruta pública; no abrir puertos del router ni publicar MinIO/Postgres/Redis/backend.
- Runbook de rollback y prueba de caída/recuperación.

**Termina cuando:** usuarios externos verificados reproducen HLS por el subdominio de test; administración e ingestión siguen restringidas.

---

## Fase H — Cliente Android (plan separado, posterior)

**Objetivo:** no bloquear la beta web.

- Evaluar después de una beta estable; reutiliza los mismos contratos de API. Sin cifrado/DRM web.

---

## Pruebas transversales

- Backend: pytest para auth, autorización, migraciones, planes, PIN, tokens de media, jobs y storage simulado.
- Frontend: Playwright para registro/verificación, perfiles, catálogo, HLS, reanudación y admin.
- Integración: Compose efímero con PostgreSQL/Redis/MinIO, fixture de video corto y migración desde el esquema actual.
- Rendimiento: 5 clientes HLS 30 min; registrar CPU, RAM, I/O, subida, errores y cambios de bitrate.