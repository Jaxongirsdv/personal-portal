@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 goto nonode
if not exist "node_modules\" call npm install
if errorlevel 1 goto failed
node "%~dp0scripts\open-office.mjs" %*
if errorlevel 1 goto failed
exit /b 0

:nonode
echo Для ИИ-офиса нужен Node.js 22 или новее: https://nodejs.org
pause
exit /b 1

:failed
echo ИИ-офис остановился с ошибкой.
pause
exit /b 1
