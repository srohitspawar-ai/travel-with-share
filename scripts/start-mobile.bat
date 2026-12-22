@echo off
REM Expo dev server for the phone app (scan the QR code with Expo Go)
cd /d "%~dp0..\mobile"
npx expo start
