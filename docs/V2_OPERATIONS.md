# Titoflix V2: arranque privado

1. Copiá `.env.example` a `.env` y reemplazá todos los valores `CHANGE_ME`.
2. Ejecutá `manager.bat`, opción **1**.
3. Creá o actualizá el administrador explícitamente con la opción **5**.

La app queda en `http://localhost:3000` y Mailpit sólo local en `http://localhost:8025`. Cloudflare y `titoflix.watch` permanecen desactivados. Antes de actualizar una instalación existente, usá el backup de PostgreSQL y copiá el directorio configurado por `MEDIA_DATA_PATH` a otro disco.

## Pipeline asincrono de media (Fase B)

- Al subir un video (pelicula o episodio) la API guarda el **original** en MinIO, crea un `media_jobs` (`QUEUED`) y responde al instante con `processing_job_id`. El worker Dramatiq descarga el original, transcodifica las variantes y publica el recurso cuando termina.
- El estado de cada job se ve en el admin (pestañas del dashboard, panel "Procesamiento de media"): `QUEUED / PROCESSING / READY / FAILED`, con intentos y mensaje de error. Los jobs fallidos tienen botón "Reintentar".
- **Reintentos**: Dramatiq reintenta un job hasta 3 veces con backoff. Al reiniciar la API o el worker, los jobs que quedaron en `PROCESSING` (crash a mitad de transcodificación) vuelven a `QUEUED` y se reprocesan. Un job `READY` nunca se reprocesa.
- **Calidades**: por defecto se generan **FHD y QHD**. El 4K se genera sólo si `MEDIA_ENABLE_4K=true` y el original lo permite (experimental; el cómputo por video sube mucho).
- **Política de retención de originales**: el original se conserva en MinIO bajo `media/<carpeta>/*-original` para permitir reprocesamiento. Se pueden limpiar los originales de jobs `READY` con más de `MEDIA_ORIGINAL_RETENTION_DAYS` días (por defecto 30). No hay tarea programada en Docker: la limpieza es manual. **Operación**: `manager.bat` opción **14** corre `python -m src.scripts.cleanup_originals` (dry-run con opción **15**). El script busca jobs `READY` con `source_storage_key` no nulo y `finished_at` anterior al cutoff; borra el objeto de MinIO y setea `source_storage_key=NULL` en la fila (el job sigue siendo `READY` para auditoría). El script es idempotente y procesa cada job en su propia transacción lógica: si falla el `delete_object` de MinIO para un job, deja la fila intacta y sigue con el resto. NO borrar originales de jobs `QUEUED/PROCESSING/FAILED` (la query los excluye explícitamente).

## HLS adaptativo (Fase C)

- **Generación HLS**: al procesar un video se genera un paquete HLS con fMP4 (cmaf). La ladder de renditiones se adapta a la resolución del original:
  - Original ≤ 720p → 360p + 720p
  - Original ≤ 1080p → 360p + 720p + 1080p
  - Original > 1080p → 360p + 720p + 1080p (capped)
- **Archivos generados** (bajo `media/<carpeta>/hls/`): `master.m3u8`, `<quality>/index.m3u8`, `<quality>/init.mp4`, `<quality>/seg_NNNNN.m4s`, `poster.webp` (miniatura del primer frame).
- **Auth HLS**: los playlists y segmentos se sirven con token JWT temporal (TTL configurable con `MEDIA_HLS_TOKEN_MINUTES`, default 720 min). El token contiene `resource_type`, `resource_id`, `quality` y `action=hls`. El backend reescribe los URIs de los playlists para que apunten a la API con el token incluido, y sirve los segmentos como proxy streaming desde MinIO.
- **Playback**: el endpoint `/playback` devuelve `hls_url` cuando el contenido tiene `hls_storage_key`. El frontend usa hls.js (o HLS nativo en Safari/iOS) con selector de calidad in-player (360p / 720p / 1080p / Auto).
- **Traffico**: el tráfico HLS pasa íntegramente por el gateway (`localhost:3000` → `/api/v1/.../hls/...`). No se expone MinIO externamente. Los segmentos se sirven con `Cache-Control: private, max-age=300`.
- **Refresh de URLs**: hls.js re-fetch el master playlist cada `targetDuration` segundos (6 s) y el `X-Accel-Redirect` lleva el query string del presigned URL (corregido en commit `8176f45`). El token HLS dura 12 h; las URLs firmadas de los segmentos duran 10 min. Si una sesión excede cualquiera de los dos, el player re-llama a `/playback` y reconstruye hls.js preservando `currentTime`.
- **Player**: `app/reproducir/page.tsx` usa hls.js (o HLS nativo en Safari/iOS). En `beforeunload` y `pagehide` envía la última posición con `navigator.sendBeacon` (fallback `fetch+keepalive`). Reporte cada 5 s, marca `terminado=true` al cruzar 90% del video. Selector de calidad (Auto / 360p / 720p / 1080p) en el reproductor.
- **Rate limit en /playback**: 60 tokens / 5 min por IP (en `rate_limiting_middleware.py`). Suficiente para sesiones largas y recargas; un atacante desde una IP no puede saturar el endpoint.
- **Migración**: `20260820_02_hls_storage` agrega `hls_storage_key` (nullable) a `contenidos` y `episodios`. Videos procesados antes de Fase C siguen sirviéndose por `/stream` (MP4 directo). El `hls_url` solo aparece para contenido transcodificado después de la migración.
