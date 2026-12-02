@echo off
setlocal
cd /d "%~dp0"
set "ADLAB_PORTABLE=%~dp0AI-AdLab-Local.html"
if /i "%~1"=="--offline" goto offline
if not exist "frontend\dist\index.html" (
  echo Build the frontend first with npm install and npm run build inside frontend.
  goto offline
)
if /i "%~1"=="--full" goto setup-full
if exist ".venv\adlab-ready" goto serve-full
goto serve-local

:setup-full
if not exist ".venv\Scripts\python.exe" (
  where py >nul 2>nul
  if errorlevel 1 (
    python -m venv .venv
  ) else (
    py -3 -m venv .venv
  )
  if errorlevel 1 goto serve-local
)
if not exist ".venv\adlab-ready" (
  ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check --retries 1 --timeout 10 -r backend\requirements.txt
  if errorlevel 1 goto serve-local
  type nul > ".venv\adlab-ready"
)

:serve-full
echo Visit http://127.0.0.1:8000 after the server starts.
echo Researcher password: data\researcher-password.txt
".venv\Scripts\python.exe" -m uvicorn adlab.app:app --app-dir backend --host 127.0.0.1 --port 8000
if errorlevel 1 goto serve-local
exit /b 0

:serve-local
echo Starting the local SQLite demo server at http://127.0.0.1:8000
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" backend\local_demo.py 8000 --open
) else (
  where py >nul 2>nul
  if errorlevel 1 (
    python backend\local_demo.py 8000 --open
  ) else (
    py -3 backend\local_demo.py 8000 --open
  )
)
if errorlevel 1 goto failed
exit /b 0

:offline
if not exist "%ADLAB_PORTABLE%" goto failed
echo Opening the offline demo. Study responses are stored in this browser.
start "" "%ADLAB_PORTABLE%"
exit /b %errorlevel%

:failed
echo Startup did not complete. Check the error above and see README.md.
pause
exit /b 1
