@echo off
setlocal
cd /d "%~dp0"

echo Checking SmartPrinter services...

powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $h=Invoke-RestMethod 'http://127.0.0.1:5000/api/health' -TimeoutSec 3; if($h.database -eq 'connected'){exit 0} } catch {}; exit 1"
set BACKEND_READY=%ERRORLEVEL%

powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r=Invoke-WebRequest 'http://127.0.0.1:5173/' -TimeoutSec 3 -UseBasicParsing; if($r.StatusCode -ge 200 -and $r.StatusCode -lt 500){exit 0} } catch {}; exit 1"
set FRONTEND_READY=%ERRORLEVEL%

if "%BACKEND_READY%"=="0" if "%FRONTEND_READY%"=="0" (
    echo SmartPrinter is already running.
    start "" "http://127.0.0.1:5173/admin/login"
    exit /b 0
)

start "SmartPrinter Startup" powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\wait-and-open.ps1"

echo Starting SmartPrinter development services...
echo Press Ctrl+C in this window to stop the application started by this launcher.
call npm run dev
set EXIT_CODE=%ERRORLEVEL%
echo SmartPrinter development services stopped.
exit /b %EXIT_CODE%
