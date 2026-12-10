@echo off
setlocal
title my money

cd /d "%~dp0mobile"

echo.
echo   my money
echo   ========
echo.

REM ---- Node present? -------------------------------------------------
where node >nul 2>nul
if errorlevel 1 (
    echo   [X] Node.js is not installed.
    echo       Install it from https://nodejs.org then run this again.
    echo.
    pause
    exit /b 1
)

REM ---- Dependencies --------------------------------------------------
set CLEARCACHE=
if not exist "node_modules\" (
    echo   [1/3] Installing dependencies. First time only - a few minutes.
    echo.
    call npm install
    if errorlevel 1 (
        echo.
        echo   [X] npm install failed. Scroll up for the reason.
        pause
        exit /b 1
    )
    set CLEARCACHE=-c
) else (
    echo   [1/3] Dependencies ready.
)

REM ---- Supabase config -----------------------------------------------
if not exist ".env" (
    if exist ".env.example" copy ".env.example" ".env" >nul
    echo   [!] No config found. Opening mobile\.env in Notepad.
    echo       Paste your Supabase URL and anon key, save, then close Notepad.
    echo.
    notepad ".env"
    set CLEARCACHE=-c
)

findstr /r /c:"^EXPO_PUBLIC_SUPABASE_URL=." ".env" >nul
if errorlevel 1 (
    echo   [X] EXPO_PUBLIC_SUPABASE_URL is empty in mobile\.env
    echo       Supabase dashboard: Project Settings - API
    pause
    exit /b 1
)

findstr /r /c:"^EXPO_PUBLIC_SUPABASE_ANON_KEY=." ".env" >nul
if errorlevel 1 (
    echo   [X] EXPO_PUBLIC_SUPABASE_ANON_KEY is empty in mobile\.env
    echo       Supabase dashboard: Project Settings - API
    pause
    exit /b 1
)

echo   [2/3] Supabase config found.

REM ---- "run.bat clean" forces a fresh bundle --------------------------
if /i "%~1"=="clean" set CLEARCACHE=-c

echo   [3/3] Starting the app. Your browser will open by itself.
echo.
echo         Phone testing: install "Expo Go" and scan the QR code below.
echo         Stop the app:  press Ctrl+C twice in this window.
echo.

call npx expo start --web %CLEARCACHE%

echo.
echo   App stopped.
pause
