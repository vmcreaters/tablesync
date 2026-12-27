@echo off
title TableSync — Smart Restaurant System
cd /d "%~dp0"
echo Starting TableSync Server on http://localhost:4000 ...
start "" cmd /c "timeout /t 4 >nul && start http://localhost:4000/login"
node server/src/index.js
pause
