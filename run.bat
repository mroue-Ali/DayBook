@echo off
rem Starts the whole app locally: site, API and database.
rem   run.bat           build if needed, start, open it
rem   run.bat logs      follow the logs
rem   run.bat password  set a new password for the login
rem   run.bat stop      stop everything (the data is kept)
setlocal
cd /d "%~dp0"

if not exist ".env" (
    echo No .env file found. Copy .env.example to .env and fill it in first ^(see README.md^).
    goto :fail
)

docker info >nul 2>&1
if not errorlevel 1 goto :ready
echo Starting Docker Desktop...
start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
set /a tries=0
:waitdocker
ping -n 4 127.0.0.1 >nul
docker info >nul 2>&1
if not errorlevel 1 goto :ready
set /a tries+=1
if %tries% lss 60 goto :waitdocker
echo Docker did not start. Open Docker Desktop and try again.
goto :fail

:ready
if /i "%~1"=="stop" (
    docker compose down
    exit /b
)
if /i "%~1"=="logs" (
    docker compose logs -f
    exit /b
)
if /i "%~1"=="password" (
    docker compose exec web python -m app.cli reset-password
    exit /b
)

echo Building and starting. The first run downloads a lot and can take a while...
docker compose up -d --build
if errorlevel 1 goto :fail

echo Waiting for the app...
set /a tries=0
:waitsite
curl -fs -o nul http://localhost:8090/healthz && goto :up
set /a tries+=1
if %tries% geq 40 (
    echo The app is not answering. Its last log lines:
    docker compose logs --tail 30 web
    goto :fail
)
ping -n 3 127.0.0.1 >nul
goto :waitsite

:up
echo.
echo App:   http://localhost:8090   (sign in with APP_USERNAME and APP_PASSWORD from .env)
echo Stop:  run.bat stop
start "" http://localhost:8090
exit /b 0

:fail
echo.
pause
exit /b 1
