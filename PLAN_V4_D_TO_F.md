# Plan V4 — Fase D, E, F

This document picks up from the end of Fase C (commit `4f8e7a4`).
The current state of the codebase: Fase A, B, C are complete (with the
remaining item being the 5×30-min capacity soak test, which is a manual
task not implemented in code).

The work in Plan V4 covers three of the plan's phases that haven't been
started yet: **Fase D (Seguridad)**, **Fase E (Calidad de código)**, and
**Fase F (Operación)**. They are presented in a strict linear order
because later phases build on artifacts introduced in earlier ones.

A new session should treat this file as a literal checklist. Each item
has a `How to verify` line so the implementer can confirm the work
without guessing.

---

## Pre-flight (every session)

```bash
cd C:\Users\joaqu\Documents\GitHub\Titoflix
git status
git log --oneline -5
docker compose ps
```

Expected: clean working tree, latest commit `4f8e7a4`, all 8 services
`Up`. The 4 "unhealthy" services (backend/worker/frontend/mailpit) are
showing a false-positive healthcheck; the actual process is running.
Verify with a curl to a real endpoint:

```bash
docker compose exec redis redis-cli FLUSHDB
curl -sS -X POST -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"TwelveCharTestPw"}' \
  http://localhost:3000/api/v1/auth/login | head -c 100
```

If this returns a `{"access_token":...}` payload, the stack is up.

If the backend isn't running or `.env` was reset, follow the
`/docs/PLAN_V3.md` "Fase 0 cleanup" section: regenerate `.env` with
`scripts/ensure-env.ps1`, wipe volumes with `docker compose down -v`,
and bring up with `docker compose up -d --build`.

Always compile before committing:

```bash
cd backend && python -m compileall src
cd ../frontend && ./node_modules/.bin/tsc --noEmit
cd ..
```

---

## Fase D — Seguridad y contrato de API

**Objetivo (per `docs/PLAN_V3.md`):** proteger la beta sin romper lo
existente. Rate limiting con Redis para login, registro, reset, PIN,
media y uploads; límites de payload y tipos de archivo en servidor.
Logs estructurados con request ID; auditoría de acciones
administrativas. Paginación obligatoria en catálogo, búsqueda,
cuentas y admin + índices PostgreSQL (email, FKs, progreso, búsqueda).
Cabeceras de seguridad desde el gateway; CORS estricto por entorno.

**Termina cuando:** acceso cruzado devuelve 403/404; endpoints
sensibles limitados; listados grandes no cargan todo; OpenAPI documenta
contratos.

### D.1. Auth-gate `/api/v1/assets/{path:path}` (HIGH, ⏱ 5 min)

**Status:** Currently unauthenticated. `assets_router.py:11-25`
matches any `/assets/<path>` and streams from MinIO with no `get_current_user_from_swagger`
check. Any anonymous browser can fetch anything under
`S3_ASSETS_PREFIX/`.

**How to fix:** add `Depends(get_current_user_from_swagger)` to the
route signature. Decide whether the same auth applies to `GET` only or
to all methods. Probably `GET` only is enough for assets.

**Where:** `backend/src/routers/asset_router.py:11`.

**How to verify:**
```bash
JWT=$(curl -sS -X POST -H "Content-Type: application/json" -d '{"email":"admin@example.com","password":"TwelveCharTestPw"}' http://localhost:3000/api/v1/auth/login | python -c "import sys,json; print(json.load(sys.stdin)['access_token'])")
# Anonymous (should 401):
curl -sS -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/v1/assets/contenidos/1/portadas/some.png
# With auth (should 200 or 404):
curl -sS -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $JWT" http://localhost:3000/api/v1/assets/contenidos/1/portadas/some.png
```

### D.2. Per-route `client_max_body_size` in nginx (MEDIUM, ⏱ 10 min)

**Status:** `gateway/nginx.conf:2` has a single global
`client_max_body_size 20g;` inside `http {}`. A 20 GB request to
`/api/v1/contenidos` is accepted. The worker has `dramatiq src.workers
--processes 1 --threads 1` and can't transcode that; we'd OOM the
laptop.

**How to fix:** move the upload limit into the `location` block:

```
location /api/v1/contenidos {
    # 25 GB hard cap; match docker --shm-size and worker RAM.
    client_max_body_size 25g;
    proxy_pass http://backend:8000;
    proxy_request_buffering off;
    proxy_http_version 1.1;
}
location /api/v1/episodios { client_max_body_size 25g; ... }
location /api/v1/assets/   { client_max_body_size 10m; ... }  # images only
location /api/v1/ { proxy_pass http://backend:8000; }            # default 1m
location / { proxy_pass http://frontend:3000; }
location ~ ^/_minio/... { ... }
```

**Where:** `gateway/nginx.conf:2`.

**How to verify:** upload a 30 MB file to a non-upload path (e.g.
`POST /api/v1/auth/login` with a 30 MB body) — should get HTTP 413
from nginx. Upload a 30 MB asset to `/api/v1/assets/...` — should
succeed (or fail with backend's own limit, not nginx's 413).

### D.3. Strengthen CORS production validation (LOW, ⏱ 10 min)

**Status:** `app.py:43-51` lets `development` use `["*"]` and otherwise
parses `CORS_ORIGINS`. `env.py:56-60` `validate_runtime_settings` doesn't
check that `CORS_ORIGINS` is non-empty or non-localhost in production.
A misconfigured prod that left the default `"http://localhost:3000,..."`
would still serve localhost.

**How to fix:** add to `validate_runtime_settings` in
`backend/src/config/env.py`:

```python
if settings.ENVIRONMENT != "development":
    origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
    if not origins or any("localhost" in o or "127.0.0.1" in o for o in origins):
        raise RuntimeError(
            "CORS_ORIGINS no puede estar vacio ni contener localhost/127.0.0.1 fuera de development"
        )
```

**How to verify:** set `ENVIRONMENT=production` and `CORS_ORIGINS=http://localhost:3000`,
restart backend, observe that startup fails with the new error.

### D.4. Request-ID propagation in error responses (LOW, ⏱ 10 min)

**Status:** `app_error_handler` doesn't include `request_id` in the
error body. `LoggingMiddleware` already generates and logs it.

**How to fix:** modify `backend/src/middlewares/error_middleware.py`
(or wherever `app_error_handler` is) to pull `request.state.request_id`
and put it in the response JSON.

**How to verify:** trigger any 4xx, observe the body has a
`request_id` field that matches the `x-request-id` response header.

### D.5. Paginate `GET /contenidos` and `GET /episodios` (MEDIUM, ⏱ 20 min)

**Status:** `product_router.py` list endpoints return
`list[ContenidoResponseDTO]` with no `page`/`page_size` query
parameters. Frontend loads the whole list and filters client-side
(`frontend/app/(browse)/inicio/page.tsx`, `peliculas/page.tsx`, etc.).

**How to fix:** convert `/contenidos` and `/episodios` to use the
`paginate_query` helper from `src/utils/pagination.py` (already used
by `/contenidos/top` and `/generos`). Add `page: int = Query(1, ge=1)`
and `page_size: int = Query(50, ge=1, le=200)` query params. Return
`PaginatedResponse[ContenidoResponseDTO]`.

**Where:** `backend/src/routers/product_router.py:480` (`list_contenidos`)
and similar `list_episodios`.

**How to verify:**
```bash
curl -sS "http://localhost:3000/api/v1/contenidos?page=1&page_size=5" -H "Authorization: Bearer $JWT"
# Should return {items: [...], total: N, page: 1, page_size: 5, total_pages: M}
```

### D.6. Frontend pagination UI (MEDIUM, ⏱ 30 min)

**Status:** Browse pages (`/inicio`, `/peliculas`, `/series`,
`/mi-lista`) fetch the whole list and slice client-side.

**How to fix:** add infinite scroll or a "Load more" button that
fetches the next page. The simplest: change the response shape on
the frontend to use `data.items` and `data.total_pages`, render a
"Load more" button that bumps `page`.

**Where:** `frontend/app/(browse)/inicio/page.tsx`, `peliculas/page.tsx`,
`series/page.tsx`, `mi-lista/page.tsx`, and the central
`useContenidos` / `useEpisodios` hooks in
`frontend/components/AdminDashboard.tsx`.

### D.7. Remove dead `localStorage` helpers in `api.ts` (LOW, ⏱ 5 min)

**Status:** The audit found `getStoredAccount`/`setStoredAccount`/
`removeStoredAccount`/`getSelectedProfile`/`setSelectedProfile`/
`removeSelectedProfile` (api.ts:330-374) have no callers. They're not
JWTs but the plan's invariant is "no JWT in localStorage" — the
profile token lives in the in-memory `accessToken`, so this is
non-blocking, but the helpers are confusing.

**How to fix:** delete those six functions and the `StoredAccount`
type if unused.

**How to verify:** `grep -rn "getStoredAccount\|setStoredAccount\|removeStoredAccount\|getSelectedProfile\|setSelectedProfile\|removeSelectedProfile" frontend/ backend/`
should return zero hits.

### D.8. Remove dead `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars (LOW, ⏱ 2 min)

**Status:** `env.py:43-44` declares them; no code reads them.

**How to fix:** delete the two lines from `env.py`.

### D.9. Reset `AuthAccountSchema.email_verified` default (LOW, ⏱ 2 min)

**Status:** `schemas/auth_schema.py:49` (after recent edits) has
`email_verified: bool = True` as default. New schemas created without
that field would default to verified.

**How to fix:** change the default to `False` to match the
`user_model.py` column default.

**How to verify:** inspect the response from `POST /auth/register` —
the returned `AuthAccount` should have `email_verified: false`.

### D.10. Audit admin actions (MEDIUM, ⏱ 60 min)

**Status:** No structured audit log of admin actions (create/delete
user, change role, modify content, delete job).

**How to fix:** add a simple `audit_log` table and write to it from
the admin-only routers (`user_router.py`, `product_router.py` delete
endpoints, `media_job_retry`). Fields: `cuenta_id`, `action`,
`target_type`, `target_id`, `metadata` (jsonb), `created_at`.

**How to verify:** call any admin action, then
`docker compose exec postgres psql -U postgres -d titoflix -c "SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 3;"`.

---

## Fase E — Calidad de código y experiencia

**Objetivo:** reducir deuda sin reescribir la UI. Dividir
`AdminDashboard` (1079 líneas) y `BrowseHeader` (218 líneas); borrar
legacy muerto. Skeletons, carga diferida, imágenes optimizadas.
Búsqueda con full-text de PostgreSQL. Subtítulos VTT opcionales.

**Termina cuando:** las funciones existentes pasan regresión;
componentes divididos; búsqueda paginada.

### E.1. Continue `AdminDashboard` decomposition (MEDIUM, ⏱ 90 min)

**Status:** Already partially split (commit `eeb1ba6`). The
`AdminDashboard.tsx` file is 1079 lines. It's the only mega-file
left after Fase E began.

**How to fix:** identify the two or three remaining sections
(catalog management, profile/perfil management, etc.) and extract
them to a `components/Admin/<Section>Tab.tsx`. Use the existing
`AdminCrearTab` / `AdminModificarTab` / `AdminEliminarTab` /
`AdminPermisosTab` / `AdminReportesTab` as templates. Use the
existing `Admin/shared.tsx` for shared form pieces.

**How to verify:** `wc -l frontend/components/AdminDashboard.tsx`
should drop below 600 lines; the new tab files each compile
cleanly with `tsc --noEmit`.

### E.2. Continue `BrowseHeader` decomposition (DONE)

**Status:** Already done (218 lines, down from 729 — moved to
`components/browse/`). Skip this item.

### E.3. Remove dead `legacy` components (LOW, ⏱ 15 min)

**Status:** `AGENTS.md` mentions legacy `Header`, `LoginScreen`,
`ProfileSelector`, `ContentDetail`, `VideoPlayer` as deleted. Confirm
they're not referenced from `frontend/components/index.ts` and
delete any leftover files.

**How to fix:** `grep -rn "Header\b\|LoginScreen\|ProfileSelector\|ContentDetail\|VideoPlayer" frontend/`
to find references. Remove any unused files. Empty
`components/index.ts` entries.

### E.4. Add full-text search indexes (LOW, ⏱ 30 min)

**Status:** Migration `20260822_01_fulltext_search.py` adds a
`search_vector` column and a GIN index. The frontend search bar
(`/buscar`) may not be using it.

**How to fix:** confirm `GET /contenidos?buscar=foo` issues a
`to_tsquery('simple', :q)` against `search_vector`. Update the
endpoint to use the GIN-indexed column. Add a similar column to
`episodios` if not present.

**How to verify:**
```sql
EXPLAIN SELECT id FROM contenidos WHERE search_vector @@ to_tsquery('simple', 'matrix');
# Should show "Bitmap Index Scan on ix_contenidos_search"
```

### E.5. Add `loading="lazy"` to thumbnail `<img>` tags (LOW, ⏱ 20 min)

**Status:** Browse pages render many `ContentCard` thumbnails at
once. With `next/image` default eager loading, this is wasteful.

**How to fix:** find all `<img>` tags in `frontend/components/`,
`frontend/app/`, and add `loading="lazy"` to ones that are below
the fold. The next/image `Image` component already does this for
its own usage; just verify.

**How to verify:** open `Network` tab in browser dev tools, scroll
the homepage, and observe that thumbnail requests for off-screen
images are deferred.

### E.6. Add `next/dynamic` for heavy components (LOW, ⏱ 15 min)

**Status:** `AdminDashboard` imports many large components
synchronously.

**How to fix:** wrap the tab bodies in `dynamic(() => import('./Admin/<Tab>'), { ssr: false })` so they're loaded only when the user navigates to that tab.

---

## Fase F — Operación, backup y observabilidad mínima

**Objetivo:** laptop operable y recuperable antes de exponer beta.
Healthchecks reales de gateway, API, postgres, redis, minio y worker;
logs rotados. Backup diario: `pg_dump` + espejo de MinIO a segundo
disco; retención definida y restore probado en entorno limpio.
Alertas de disco y de job fallido.

**Termina cuando:** un restore en entorno limpio funciona; el servicio
se recupera tras reiniciar cada contenedor.

### F.1. Real healthcheck for backend (MEDIUM, ⏱ 15 min)

**Status:** `docker-compose.yml:84-88` has
`curl -f http://localhost:8000/health`. `/health` returns 200 only if
postgres + redis + minio checks pass (`app.py:91-118`). The
healthcheck fires every 10s. The "unhealthy" state may indicate a
flapping check.

**How to fix:** bump the threshold. The "unhealthy" appearance is
because the check waits for all three deps to be reachable at the same
instant; with the first cold start it can fail. Add a `start_period:
30s` to give the backend time to warm up:

```yaml
healthcheck:
  test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
  interval: 10s
  timeout: 5s
  retries: 5
  start_period: 30s
```

**How to verify:** `docker compose up -d --build backend` and watch
the status — should go from `health: starting` to `healthy` within
30 seconds, not flip back to `unhealthy` repeatedly.

### F.2. Real healthcheck for worker (MEDIUM, ⏱ 10 min)

**Status:** Currently `pgrep -f 'dramatiq src.workers' >/dev/null`. This
is process-level only — the worker process is alive but it could be
wedged on a single FFmpeg invocation.

**How to fix:** add a small healthcheck endpoint. Two options:
1. Have the worker periodically write a heartbeat to Redis
(`worker:heartbeat:<pid>` with a TTL). The docker healthcheck
queries Redis to verify it's fresh.
2. Use the existing `reset_stale_processing_jobs` to count
PROCESSING jobs older than N minutes; if 0, the worker is healthy.
Use a sidecar script that runs `docker compose exec backend python -c "..."`.

The heartbeat approach is simpler. Add a tiny loop in `worker_main.py`:

```python
import threading
def heartbeat_loop():
    while True:
        try:
            r.set("worker:heartbeat", time.time(), ex=30)
        except Exception:
            pass
        time.sleep(10)
threading.Thread(target=heartbeat_loop, daemon=True).start()
```

Then `docker-compose.yml` worker healthcheck becomes
`["CMD-SHELL", "redis-cli get worker:heartbeat | awk '{ if ($1 > systime() - 30) exit 0; else exit 1 }'"]`.

**How to verify:** kill the worker (`docker compose kill worker`).
The healthcheck flips to `unhealthy` within 10 seconds (the heartbeat
TTL). Restart and confirm it goes back to `healthy` after the next
heartbeat fires.

### F.3. Restore-test the MinIO mirror (MEDIUM, ⏱ 90 min)

**Status:** `manager.bat:97-105` (`backup-full` option 12) only runs
`mc alias set` for MinIO. There is no actual `mc mirror` step. The
plan calls for a daily MinIO mirror to a second disk.

**How to fix:** write `scripts/backup-minio.sh` (POSIX) and
`scripts/backup-minio.ps1` (Windows) that:

1. `mc alias set local http://minio:9000 $MINIO_ROOT_USER $MINIO_ROOT_PASSWORD`
2. `mc mirror --remove --overwrite local/titoflix-media /backup/titoflix-media/$(date +%F)/`
3. Prune backups older than 7 days.

Wire it into `manager.bat` option 12 (replace the current no-op).

**How to verify:** run the script, then `docker compose exec minio mc ls /backup/titoflix-media/$(date +%F)` shows the same buckets as `local`. Then `rm -rf` a few test objects from `local` and run `mc mirror --overwrite` from `/backup` to `local` — the deleted objects come back.

### F.4. Restore-test pg_dump (MEDIUM, ⏱ 30 min)

**Status:** `manager.bat:78-84` runs `pg_dump`. `manager.bat:113-128`
restores from a file. Neither has been end-to-end tested.

**How to fix:** in a clean test, take a backup, `docker compose down -v`
to wipe postgres, bring back up, restore. The `cuenta` row for
`admin@example.com` and any test contenidos should reappear.

**How to verify:** run the test and document the steps. This is a
manual check.

### F.5. MinIO log rotation (LOW, ⏱ 5 min)

**Status:** `docker-compose.yml:39-43` has `max-size: 10m, max-file: 3`
for minio. Other services have the same. This is fine.

Skip.

### F.6. Backend log rotation (LOW, ⏱ 10 min)

**Status:** Same as above for backend. The `titoflix` logger
(`LoggingMiddleware`) logs JSON-ish text, not structured. Plan calls
for "structured logging with request IDs".

**How to fix:** change `logging.basicConfig` in
`backend/src/middlewares/logging_middleware.py` to use a structured
formatter (e.g. `python-json-logger` or hand-rolled). The audit
called this out but the project doesn't have the dep installed. Either
add the dep or write a thin JSON formatter.

**Where:** `backend/src/middlewares/logging_middleware.py:7-12`.

### F.7. Disk-usage alert (LOW, ⏱ 30 min)

**Status:** No disk alerts. Plan calls for them.

**How to fix:** write a `scripts/check-disk.sh` / `.ps1` that
returns non-zero if any volume is >85% full. Wire it into a
scheduled task (cron / Task Scheduler) outside the container.

### F.8. Failed-job alert (LOW, ⏱ 15 min)

**Status:** `media_jobs` has rows in `FAILED` state. Plan calls for
alerts when a new FAILED job appears.

**How to fix:** add a tiny `scripts/check-failed-jobs.sh` that
returns non-zero if `SELECT count(*) FROM media_jobs WHERE status='FAILED'
AND created_at > now() - interval '5 minutes'` > 0. Wire it into a
scheduled task or into the worker's existing periodic reset to log a
warning.

---

## Manual items not implemented in code (don't forget)

These are flagged in Plan V3 and not done in this batch. They are
manual tasks, not code:

- **5×30 min capacity soak test.** Open the same video in 5 browser
  tabs (or use `ffplay`) for 30 minutes. Record CPU, RAM, network
  I/O. The Plan V3 "Termina cuando" for Fase C requires this.
- **2GB+ video upload test.** The audit found the nginx body limit
  was 20g, fine, but the worker has `--processes 1 --threads 1` so
  transcode is single-threaded. Verify a real ~2 GB upload finishes
  in reasonable time without OOM.

---

## Done (audit results from this session)

For the new session's reference, here's the state of completed work:

| Commit    | What                                                              |
|-----------|-------------------------------------------------------------------|
| `0301891` | Fix: export `is_admin_user` from `src.middlewares`               |
| `aa1ff91` | Fix: idempotent migrations + ASGI middlewares + worker entry      |
| `8bd5a25` | ensure-env.ps1: also generate service secrets                     |
| `4f19980` | Fix: unwrap `UploadFile` before passing to boto3                   |
| `00f5014` | Fase C: async streaming fallback when X-Accel-Redirect off        |
| `9a82617` | Fase B+D: magic byte validation on video uploads                   |
| `96d1305` | Fase B: move `reset_stale_processing_jobs` out of import time     |
| `6f68fff` | Fase B: original-retention cleanup script + manager options        |
| `ad1e306` | Fase B: UPLOADING state in `media_jobs`                          |
| `fc07cdc` | Fase 0: docs/artifact cleanup (no admin1234, no index.html)      |
| `161761b` | Fase 0: runtime cleanup (Query import, dead stubs, healthcheck)  |
| `5598ed0` | Fase C: HLS segments via X-Accel-Redirect                        |
| `9587239` | V2: role as single source of truth (drops is_admin)              |
| `7e6778e` | Cleanup: three pre-testing bugs (parser, admin-login, UPLOADING)  |
| `50f3d94` | Fix: e2e bugs (list_recent_query, source_storage_key, thumbnail)  |
| `a36b51f` | Fix: clean up media_jobs on content delete                       |
| `8176f45` | Fix: X-Accel-Redirect preserves presigned query string            |
| `4f8e7a4` | **Fase C polish: sendBeacon, URL refresh, rate limit, path guard** |

---

## New-session checklist

1. **Pre-flight** (see top of this file).
2. **Pick the next item** from Fase D — start with **D.1** (auth-gate
   `/assets`) since it's a 5-minute fix and a real security gap.
3. **One commit per item** with a clear message describing the bug
   or feature, the file:line evidence, and a `How to verify` snippet
   in the commit body so the next implementer can reproduce.
4. **Compile before committing**: `python -m compileall src` in
   `backend/`, `tsc --noEmit` in `frontend/`. CI doesn't run; this
   is the only safety net.
5. **If you get stuck on a bug**, don't fight it. Restore the broken
   file with `git checkout <file>`, take a different angle, and ask
   the user (or this plan doc) for guidance.
6. **When you finish a phase**, update `docs/PLAN_V3.md` to mark the
   phase complete (look for the existing `~~` strikethrough patterns).

Good luck.
