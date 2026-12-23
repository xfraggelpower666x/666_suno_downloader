@echo off
setlocal
cd /d "%~dp0"

echo ============================================================
echo   SUNO DOWNLOADER - Desktop (666SOUNDsDESIGn)
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [FEHLER] Node.js wurde nicht gefunden.
  echo Bitte Node.js LTS installieren: https://nodejs.org
  echo Danach dieses Skript erneut starten.
  pause
  exit /b 1
)

if not exist node_modules\electron\dist\electron.exe (
  echo [SETUP] Installiere Electron einmalig ^(~115 MB^) ...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [FEHLER] Electron-Installation fehlgeschlagen.
    pause
    exit /b 1
  )
)

echo [START] Starte Desktop-App ...
call npm start
set "RC=%ERRORLEVEL%"
echo.
echo Beendet mit Code %RC%.
pause