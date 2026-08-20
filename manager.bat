@echo off
setlocal
cd /d "%~dp0"
:menu
cls
echo Titoflix V2 Manager
echo ===================
echo 1. Iniciar / actualizar servicios
echo 2. Ver estado
echo 3. Ver logs (gateway, backend, worker)
echo 4. Reconstruir e iniciar
echo 5. Crear / actualizar administrador
echo 6. Backup de PostgreSQL
echo 7. Detener servicios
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
