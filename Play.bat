@echo off
setlocal
cd /d "%~dp0"
if exist "release\Reverie.exe" (
  "release\Reverie.exe" %*
) else (
  python -X utf8 server.py %*
)
if errorlevel 1 pause
