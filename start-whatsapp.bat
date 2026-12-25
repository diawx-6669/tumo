@echo off
cd /d "%~dp0"
node dist\whatsapp-demo.mjs
if errorlevel 1 pause
