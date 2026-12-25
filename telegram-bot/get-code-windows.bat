@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "ID=%~1"
if "%ID%"=="" set /p "ID=Student ID (for example TA-2023) or list: "
call npm run --silent link-code -- "%ID%"
pause
