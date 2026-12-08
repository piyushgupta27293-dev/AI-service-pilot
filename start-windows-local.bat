@echo off
cd /d "%~dp0"
echo Starting ServicePilot AI ^(Zero-Dependency Windows Server^) at http://localhost:8080
echo Keep this window open while using the website.
start "" http://localhost:8080
powershell -ExecutionPolicy Bypass -File "%~dp0backend-local.ps1" -Port 8080
pause
