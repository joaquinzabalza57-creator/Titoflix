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
- **Política de retención de originales**: el original se conserva en MinIO bajo `media/<carpeta>/*-original` para permitir reprocesamiento. Se pueden limpiar los originales de jobs `READY` con más de `MEDIA_ORIGINAL_RETENTION_DAYS` días (por defecto 30). No hay tarea programada en Docker: la limpieza es manual/script; no borrar originales de jobs `QUEUED/PROCESSING/FAILED`.
