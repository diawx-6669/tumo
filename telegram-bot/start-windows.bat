@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
node scripts\check-node.mjs
if errorlevel 1 goto end
if exist node_modules\.package-lock.json goto run
echo Installing libraries, about one minute...
call npm ci --no-audit --no-fund
if errorlevel 1 goto end
:run
call npm run --silent setup -- --if-needed
if errorlevel 1 goto end
call npm run --silent dev
goto end
:nonode
echo Node.js is not installed. Download LTS: https://nodejs.org
:end
pause
