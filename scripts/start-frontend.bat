@echo off
REM Website on http://localhost:3000 (proxies /api to localhost:8001)
cd /d "%~dp0..\frontend"
yarn dev
