# Restore test — PostgreSQL

Procedimiento manual para verificar que `backups/*.sql` producido por la
opcion 12 de `manager.bat` realmente restaura el sistema.

NO correr contra la base de datos "de produccion" del stack que esta
usando el usuario. Hacerlo en un clone.

## Pasos

1. **Snapshot del estado actual** (por si algo sale mal):
   ```bash
   docker compose exec -T postgres pg_dump -U postgres titoflix > backups/pre-restore-test.sql
   ```

2. **Generar backup fresco** con opcion 12 de `manager.bat`, o:
   ```bash
   docker compose exec -T postgres pg_dump -U postgres titoflix > backups/test-restore.sql
   ```

3. **Snapshot del contenido minimo a verificar** antes del wipe:
   ```bash
   docker compose exec postgres psql -U postgres -d titoflix \
     -c "SELECT email FROM cuentas;"
   docker compose exec postgres psql -U postgres -d titoflix \
     -c "SELECT count(*) FROM contenidos;"
   ```

4. **Wipe + restore**:
   ```bash
   docker compose down -v          # borra volumen postgres_data
   docker compose up -d --build    # arranca limpio
   docker compose exec -T postgres psql -U postgres -d titoflix < backups/test-restore.sql
   ```

5. **Verificar restauracion**: el `email` de admin y el conteo de
   contenidos del paso 3 deben coincidir.

6. **Restaurar el estado original** con `backups/pre-restore-test.sql`
   si quieres dejar el stack como estaba.

## Verificacion de MinIO

El backup de MinIO vive en `backups/backup_<timestamp>/minio/`. Para
verificarlo sin restaurar todo el bucket:

1. Elegir 2-3 objetos del backup.
2. `docker compose exec minio mc ls backups/titoflix-media/<objeto>`
   confirma que el archivo existe.
3. Para un test de restore real, crear un bucket de pruebas:
   ```bash
   docker compose exec minio mc mb local/titoflix-restore-test
   docker compose exec minio mc mirror --overwrite \
     backups/titoflix-media/ \
     local/titoflix-restore-test/
   docker compose exec minio mc ls local/titoflix-restore-test | head
   ```
   Si el listado coincide con el original, la copia es integra.