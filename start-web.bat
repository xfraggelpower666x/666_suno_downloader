@echo off
setlocal
cd /d "%~dp0"

echo ============================================================
echo   SUNO DOWNLOADER - Web Edition (666SOUNDsDESIGn)
echo ============================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
  where py >nul 2>nul
  if errorlevel 1 (
    echo [FEHLER] Python wurde nicht gefunden.
    echo Bitte Python 3.9+ installieren: https://www.python.org/downloads/
    pause
    exit /b 1
  )
  set "PY=py -3"
) else (
  set "PY=python"
)

start "Suno Downloader Backend" %PY% server/server.py --port 8777
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8777/"

echo.
echo Backend laeuft auf http://127.0.0.1:8777/
echo Zum Beenden das Backend-Konsole-Fenster schliessen.
pause