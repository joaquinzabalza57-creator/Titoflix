# Titoflix V2: arranque privado

1. Copiá `.env.example` a `.env` y reemplazá todos los valores `CHANGE_ME`.
2. Ejecutá `manager.bat`, opción **1**.
3. Creá o actualizá el administrador explícitamente con la opción **5**.

La app queda en `http://localhost:3000` y Mailpit sólo local en `http://localhost:8025`. Cloudflare y `titoflix.watch` permanecen desactivados. Antes de actualizar una instalación existente, usá el backup de PostgreSQL y copiá el directorio configurado por `MEDIA_DATA_PATH` a otro disco.
