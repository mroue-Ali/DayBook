@echo off
setlocal
title my money - build APK

cd /d "%~dp0mobile"

echo.
echo   my money - Android APK build
echo   ============================
echo.
echo   This uploads the project to Expo's free build servers and gives you
echo   a download link at the end. It usually takes 10-20 minutes.
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo   [X] Node.js is not installed. Get it from https://nodejs.org
    pause
    exit /b 1
)

REM ---- eas-cli -------------------------------------------------------
where eas >nul 2>nul
if errorlevel 1 (
    echo   [1/4] Installing eas-cli...
    call npm install -g eas-cli
    if errorlevel 1 (
        echo   [X] Could not install eas-cli.
        pause
        exit /b 1
    )
) else (
    echo   [1/4] eas-cli ready.
)

REM ---- The cloud build never sees mobile\.env, so the keys must be in
REM ---- the "preview" env block of eas.json instead.
findstr /r /c:"\"EXPO_PUBLIC_SUPABASE_URL\": \"\"" "eas.json" >nul
if not errorlevel 1 (
    echo.
    echo   [X] eas.json still has empty Supabase values.
    echo.
    echo       The build runs on Expo's servers and cannot read your local
    echo       .env file, so the APK would install with no database.
    echo.
    echo       Opening eas.json - copy the two EXPO_PUBLIC_ values out of
    echo       mobile\.env into the "preview" env block, save, close, and
    echo       run this again.
    echo.
    notepad "eas.json"
    pause
    exit /b 1
)

echo   [2/4] eas.json is configured.

echo   [3/4] Signing in to Expo. Create a free account if you have none.
echo.
call npx eas login
if errorlevel 1 (
    echo   [X] Login failed.
    pause
    exit /b 1
)

echo.
echo   [4/4] Building. Leave this window open.
echo.
call npx eas build --platform android --profile preview

echo.
echo   Done. Open the link above on your phone to download the APK.
echo   Android will ask you to allow installing from unknown sources.
echo.
pause
