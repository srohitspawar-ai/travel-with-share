@echo off
REM Starts the Vite website on http://localhost:3000 (proxies /api to localhost:8001)
REM The two switches turn off Emergent editor helpers (read from the environment by vite.config.ts)
set DISABLE_VISUAL_EDITS=true
set DISABLE_EMERGENT_OVERLAY=true
cd /d "%~dp0..\frontend"
yarn dev
