@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting NestJS in debug mode...
echo.
npm run start:debug
pause
