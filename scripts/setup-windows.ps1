# One-time setup for TRAVEL WITH SHARE on Windows. Run from the travel-with-share folder:
#   powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Write-Host "== Backend (Python venv + packages)" -ForegroundColor Cyan
Set-Location "$root\backend"
if (-not (Test-Path ".venv")) { python -m venv .venv }
& ".\.venv\Scripts\python.exe" -m pip install --upgrade pip
& ".\.venv\Scripts\python.exe" -m pip install -r "..\configuration\requirements-windows.txt"
if (-not (Test-Path ".env")) { Copy-Item "..\configuration\backend.env.example" ".env"; Write-Host "Created backend\.env - fill in MONGO_URL, DB_NAME and your Clerk keys" -ForegroundColor Yellow }
Write-Host "== Frontend (yarn install)" -ForegroundColor Cyan
Set-Location "$root\frontend"
if (-not (Get-Command yarn -ErrorAction SilentlyContinue)) { npm install -g yarn }
yarn install
if (-not (Test-Path ".env")) { Copy-Item "..\configuration\frontend.env.example" ".env" }
Set-Location $root
Write-Host "`nDone. Next: edit backend\.env, run 'backend\.venv\Scripts\python.exe database\init_db.py', then scripts\start-all.bat" -ForegroundColor Green
