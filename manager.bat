@echo off
setlocal
cd /d "%~dp0"
:menu
cls
echo Titoflix Manager
echo ===================
echo.
echo --- Servicio ---
echo 1. Iniciar / actualizar servicios
echo 2. Ver estado
echo 3. Ver logs (gateway, backend, worker)
echo 4. Reconstruir e iniciar
echo 5. Crear / actualizar administrador
echo 6. Backup de PostgreSQL
echo 7. Detener servicios
echo.
echo --- Cloudflare Tunnel (beta externa) ---
echo 8. Iniciar tunnel (test.titoflix.watch)
echo 9. Detener tunnel
echo 10. Ver logs del tunnel
echo 11. Actualizar token del tunnel
echo.
echo --- Mantenimiento ---
echo 12. Backup completo (PostgreSQL + MinIO)
echo 13. Restaurar PostgreSQL desde backup
echo 14. Limpiar originales en MinIO (jobs READY con mas de N dias)
echo 15. Limpiar originales en MinIO (dry-run)
echo 0. Salir
echo.
set /p option=Elegi una opcion: 
if "%option%"=="1" goto start
if "%option%"=="2" goto status
if "%option%"=="3" goto logs
if "%option%"=="4" goto rebuild
if "%option%"=="5" goto admin
if "%option%"=="6" goto backup
if "%option%"=="7" goto stop
if "%option%"=="8" goto tunnel-start
if "%option%"=="9" goto tunnel-stop
if "%option%"=="10" goto tunnel-logs
if "%option%"=="11" goto tunnel-token
if "%option%"=="12" goto backup-full
if "%option%"=="13" goto restore
if "%option%"=="14" goto cleanup-originals
if "%option%"=="15" goto cleanup-originals-dry
if "%option%"=="0" goto end
goto menu

:start
call :docker || goto pausemenu
docker compose up -d
goto pausemenu

:status
call :docker || goto pausemenu
docker compose ps
goto pausemenu

:logs
call :docker || goto pausemenu
docker compose logs -f gateway backend worker
goto menu

:rebuild
call :docker || goto pausemenu
docker compose up -d --build --force-recreate
goto pausemenu

:admin
call :docker || goto pausemenu
set /p email=Email del administrador:
set /p password=Contrasena (12+ caracteres):
docker compose exec backend python -m src.scripts.bootstrap_admin --email "%email%" --password "%password%"
set "password="
goto pausemenu

:backup
call :docker || goto pausemenu
if not exist backups mkdir backups
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set stamp=%%i
docker compose exec -T postgres pg_dump -U postgres titoflix > "backups\titoflix-%stamp%.sql"
echo Backup creado en backups\titoflix-%stamp%.sql
goto pausemenu

:stop
call :docker || goto pausemenu
docker compose down
goto pausemenu

:tunnel-start
call :docker || goto pausemenu
for /f "tokens=1,* delims==" %%a in ('findstr /B "CLOUDFLARE_TUNNEL_TOKEN=" .env 2^>nul') do set "cfcheck=%%b"
if "%cfcheck%"=="" (
  echo No hay CLOUDFLARE_TUNNEL_TOKEN configurado en .env.
  echo Ejecuta la opcion 11 para configurarlo primero.
  goto pausemenu
)
set "cfcheck="
echo Iniciando Cloudflare Tunnel...
docker run -d \
  --name titoflix-cloudflared-tunnel \
  --restart unless-stopped \
  -e TUNNEL_TOKEN=%cfcheck% \
  cloudflare/cloudflared:latest tunnel --no-autoupdate run
echo Tunnel iniciado. El tunel debe apuntar a http://host.docker.internal:3000
echo Verifique en Cloudflare Dashboard > Tunnels > [su tunnel] > Configurations.
goto pausemenu
echo Iniciando Cloudflare Tunnel...
docker compose -f docker-compose.yml -f docker-compose.test.yml up -d tunnel
echo Tunnel iniciado. Verifica en Cloudflare Dashboard > Tunnels.
goto pausemenu

:tunnel-stop
call :docker || goto pausemenu
echo Deteniendo Cloudflare Tunnel...
docker stop titoflix-cloudflared-tunnel >nul 2>nul
docker rm titoflix-cloudflared-tunnel >nul 2>nul
echo Tunnel detenido.
goto pausemenu

:tunnel-logs
call :docker || goto pausemenu
docker logs -f titoflix-cloudflared-tunnel
goto menu

:tunnel-token
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\set-cloudflare-token.ps1"
goto pausemenu

:backup-full
call :docker || goto pausemenu
if not exist backups mkdir backups
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set stamp=%%i
echo --- PostgreSQL ---
docker compose exec -T postgres pg_dump -U postgres titoflix > "backups\titoflix-pg-%stamp%.sql"
echo PostgreSQL: backups\titoflix-pg-%stamp%.sql
echo --- MinIO (mirror a disco local) ---
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\backup\run-backup.ps1" -BackupRoot "%CD%\backups"
if errorlevel 1 (
  echo MinIO backup fallo. Revise los logs en backups\.
)
echo Backup completo finalizado.
goto pausemenu

:restore
call :docker || goto pausemenu
echo Backups disponibles:
dir /b backups\*.sql 2>nul
echo.
set /p backupfile=Nombre del archivo de backup (ej: titoflix-pg-20260822-120000.sql):
if not exist "backups\%backupfile%" (
  echo Archivo no encontrado: backups\%backupfile%
  goto pausemenu
)
echo ATENCION: Esto sobrescribira la base de datos actual.
set /p confirm=Escribi CONFIRMAR para continuar:
if not "%confirm%"=="CONFIRMAR" (
  echo Cancelado.
  goto pausemenu
)
echo Restaurando...
docker compose exec -T postgres pg_restore -U postgres -d titoflix --clean --if-exists < "backups\%backupfile%"
echo Restauracion completada.
goto pausemenu

:cleanup-originals
call :docker || goto pausemenu
echo Limpiando originales de MinIO de jobs READY con mas de MEDIA_ORIGINAL_RETENTION_DAYS dias...
docker compose exec -T backend python -m src.scripts.cleanup_originals
goto pausemenu

:cleanup-originals-dry
call :docker || goto pausemenu
echo Listado (sin borrar) de originales que se eliminarian con la politica actual...
docker compose exec -T backend python -m src.scripts.cleanup_originals --dry-run
goto pausemenu

:docker
docker info >nul 2>nul
if errorlevel 1 (
  echo Docker Desktop no esta disponible. Abrilo y espera al engine Linux.
  exit /b 1
)
exit /b 0

:pausemenu
echo.
pause
goto menu

:end
endlocal
