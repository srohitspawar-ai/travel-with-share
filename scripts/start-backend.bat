@echo off
REM FastAPI backend on http://localhost:8001 (reachable from phones on your Wi-Fi)
cd /d "%~dp0..\backend"
call .venv\Scripts\activate.bat
python -m uvicorn server:app --reload --host 0.0.0.0 --port 8001
