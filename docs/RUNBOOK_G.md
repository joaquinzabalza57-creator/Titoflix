# Runbook — Beta privada test.titoflix.watch

Operaciones, rollback y recuperación para la beta externa.

---

## Prerequisitos

1. **Docker Desktop** corriendo (con WSL2 backend).
2. **`.env` configurado** para test:
   - `ENVIRONMENT=test`
   - `COOKIE_SECURE=true`
   - `CORS_ORIGINS=https://test.titoflix.watch`
   - `APP_URL=https://test.titoflix.watch`
   - Credenciales reales en `POSTGRES_PASSWORD`, `MINIO_ROOT_USER/PASSWORD`, `S3_ACCESS_KEY/SECRET_KEY`.
   - `JWT_SECRET` generado (no default).
   - SMTP real configurado (`SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`).
   - `CLOUDFLARE_TUNNEL_TOKEN` configurado.
3. **DNS**: `test.titoflix.watch` debe resolverse al Cloudflare Tunnel (configurado en Cloudflare Dashboard).

---

##Levantar la beta

```powershell
# 1. Asegurar .env
.\scripts\ensure-env.ps1

# 2. Levantar stack + tunnel
docker compose -f docker-compose.yml -f docker-compose.test.yml up -d --build

# 3. Crear admin (si no existe)
docker compose exec backend python -m src.scripts.bootstrap_admin --email admin@titoflix.watch --password "contraseña-segura-12+"

# 4. Verificar
docker compose ps                                    # todos los servicios "Up"
curl https://test.titoflix.watch/health              # {"status":"ok","checks":{...}}
docker compose logs tunnel                           # tunnel conectado
```

---

## Verificar salud

```powershell
# Estado de servicios
docker compose -f docker-compose.yml -f docker-compose.test.yml ps

# Health endpoint (verifica PostgreSQL, Redis, MinIO)
curl https://test.titoflix.watch/health

# Logs en tiempo real
docker compose logs -f gateway backend worker tunnel
```

---

## Rollback — volver a desarrollo

Si la beta tiene problemas y querés volver al entorno local:

```powershell
# 1. Detener tunnel y servicios de test
docker compose -f docker-compose.yml -f docker-compose.test.yml down

# 2. Restaurar .env a desarrollo
#    Cambiar ENVIRONMENT=development, COOKIE_SECURE=false,
#    CORS_ORIGINS=http://localhost:3000, APP_URL=http://localhost:3000,
#    SMTP_HOST=mailpit, SMTP_PORT=1025

# 3. Levantar en desarrollo
docker compose up -d
```

---

## Recuperación — restaurar base de datos

### Desde backup de PostgreSQL

```powershell
# Listar backups disponibles
dir backups\*.sql

# Restaurar
docker compose exec -T postgres psql -U postgres -d titoflix < "backups\titoflix-pg-XXXX.sql"
```

### Recrear desde cero (pierde todos los datos)

```powershell
docker compose down -v          # elimina volúmenes
docker compose up -d --build    # recrea todo
docker compose exec backend python -m src.scripts.bootstrap_admin --email admin@titoflix.watch --password "..."
```

---

## Recuperación — después de reiniciar contenedores

```powershell
# 1. Levantar servicios
docker compose -f docker-compose.yml -f docker-compose.test.yml up -d

# 2. Verificar healthchecks
docker compose ps

# 3. Verificar conectividad
curl https://test.titoflix.watch/health

# 4. Verificar worker (si hay jobs de media pendientes)
docker compose logs worker --tail 20

# 5. Si el tunnel no conecta, reiniciarlo
docker compose -f docker-compose.yml -f docker-compose.test.yml restart tunnel
```

---

## Recuperación — worker fallido o jobs stuck

```powershell
# Ver jobs en estado PROCESSING stale (crash del worker)
docker compose exec backend python -c "
from src.db.connection import SessionLocal
from src.db.models.product_model import MediaJob
db = SessionLocal()
stale = db.query(MediaJob).filter(MediaJob.status == 'PROCESSING').all()
for j in stale:
    j.status = 'QUEUED'
    j.error = None
db.commit()
print(f'Reseteados {len(stale)} jobs')
db.close()
"

# Reiniciar worker
docker compose restart worker
```

---

## Rotación de logs

Docker maneja la rotación automáticamente (configurada en `docker-compose.yml`):
- `max-size: 10m` por archivo
- `max-file: 3-5` archivos por servicio

Para verificar uso de disco:

```powershell
docker system df
docker volume ls
```

---

## Monitoreo básico

### Disco
```powershell
docker system df -v
```

### Jobs fallidos
```powershell
docker compose exec backend python -c "
from src.db.connection import SessionLocal
from src.db.models.product_model import MediaJob
db = SessionLocal()
failed = db.query(MediaJob).filter(MediaJob.status == 'FAILED').count()
print(f'Jobs fallidos: {failed}')
db.close()
"
```

### Recursos de contenedores
```powershell
docker stats --no-stream
```

---

## Contacto

- Cloudflare Dashboard: https://dash.cloudflare.com
- Tunnel: Networks > Tunnels > titoflix
- Dominio: DNS > Records > test.titoflix.watch
