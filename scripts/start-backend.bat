@echo off
REM Starts the FastAPI backend on http://localhost:8001 (must run from inside backend\)
cd /d "%~dp0..\backend"
call .venv\Scripts\activate.bat
python -m uvicorn server:app --reload --port 8001
