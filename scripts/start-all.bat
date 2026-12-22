@echo off
REM Opens the backend and the website in two windows, then the browser.
start "TRAVEL WITH SHARE - backend" cmd /k "%~dp0start-backend.bat"
timeout /t 5 /nobreak >nul
start "TRAVEL WITH SHARE - website" cmd /k "%~dp0start-frontend.bat"
timeout /t 8 /nobreak >nul
start http://localhost:3000
