@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 22+ not found: https://nodejs.org & pause & exit /b 1)
node --test || (pause & exit /b 1)
echo.
node bin\obs-cli.mjs --help
pause
