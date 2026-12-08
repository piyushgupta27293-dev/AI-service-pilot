@echo off
cd /d "%~dp0backend-node"

where node >nul 2>&1
if errorlevel 1 (
  if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
  if exist "%LocalAppData%\Programs\nodejs\node.exe" set "PATH=%LocalAppData%\Programs\nodejs;%PATH%"
)

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo Install Node.js 18+ from https://nodejs.org and re-run this script.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing Node.js dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

if not defined SERVICEPILOT_ADMIN_EMAIL (
  echo [INFO] Admin sign-in is disabled until SERVICEPILOT_ADMIN_EMAIL and SERVICEPILOT_ADMIN_PASSWORD are set.
)

echo Starting ServicePilot AI ^(Node.js + Express + SQLite^) at http://localhost:8080
echo Keep this window open while using the website.
start "" http://localhost:8080
node server.js
pause
