# Windows setup guide — TRAVEL WITH SHARE

Tested layout: Windows 10/11, PowerShell. Every command below is typed in **PowerShell**
opened in the `travel-with-share` folder (Shift + right-click the folder → "Open in Terminal").

## 1. Install the tools (one time)

| Tool | Version | Download |
|---|---|---|
| Node.js | 22 LTS or newer (built on 24) | https://nodejs.org (tick "Add to PATH") |
| Yarn 1 (classic) | 1.22 | after Node: `npm install -g yarn` |
| Python | 3.11 (3.11–3.12) | https://www.python.org/downloads/windows/ — tick **"Add python.exe to PATH"** |
| MongoDB | 6 or newer | Local: https://www.mongodb.com/try/download/community (install as a Windows Service) — or free cloud: https://www.mongodb.com/atlas |
| Git (optional) | any | https://git-scm.com |

Check: `node -v`, `yarn -v`, `python --version`.

## 2. Install the project (one time)

Automatic: `powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1`

Manual equivalent:

```powershell
# backend
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r ..\configuration\requirements-windows.txt
copy ..\configuration\backend.env.example .env
cd ..

# frontend
cd frontend
yarn install
copy ..\configuration\frontend.env.example .env
cd ..
```

`configuration\requirements-windows.txt` lists only what the code imports. The original
`backend\requirements.txt` (kept unchanged) also lists Emergent workspace tools — two of them
(`jq`, `emergentintegrations`) do not install on plain Windows and are not used by this app.

## 3. Configure environment variables

Edit `backend\.env` (Notepad is fine):

```dotenv
MONGO_URL=mongodb://localhost:27017        # or your Atlas mongodb+srv://... string
DB_NAME=travel_with_share
CORS_ORIGINS=http://localhost:3000
CLERK_PUBLISHABLE_KEY=pk_test_...          # from YOUR Clerk app (see API_DOCUMENTATION.md)
CLERK_SECRET_KEY=sk_test_...
APP_TZ=Asia/Kolkata
# optional:
GOOGLE_MAPS_SERVER_API_KEY=
RAPIDAPI_KEY=
EMERGENT_PUSH_KEY=
```

Edit `frontend\.env` only if you use Google Maps on the website:

```dotenv
VITE_GOOGLE_MAPS_BROWSER_API_KEY=
```

`scripts\start-frontend.bat` also sets `DISABLE_VISUAL_EDITS=true` and `DISABLE_EMERGENT_OVERLAY=true`
(switches off Emergent's editor helpers). If you start Vite by hand, set them first:
`$env:DISABLE_VISUAL_EDITS="true"; $env:DISABLE_EMERGENT_OVERLAY="true"` (harmless either way).

## 4. Connect MongoDB and create the database

- Local MongoDB service: nothing to do, `mongodb://localhost:27017` works.
- Atlas: create a free cluster → Database Access (add a user) → Network Access (add your IP)
  → Connect → Drivers → copy the `mongodb+srv://...` string into `MONGO_URL`.

Create collections + indexes (the backend also does this automatically at start):

```powershell
backend\.venv\Scripts\python.exe database\init_db.py
```

Optional sample rides for development (backend must be running):

```powershell
backend\.venv\Scripts\python.exe database\seed_dev_data.py
```

## 5. Start the application

Easiest: double-click `scripts\start-all.bat` (opens two windows).

Or in two PowerShell windows:

```powershell
# window 1 — backend (http://localhost:8001)
cd backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn server:app --reload --port 8001

# window 2 — website (http://localhost:3000)
cd frontend
$env:DISABLE_VISUAL_EDITS="true"; $env:DISABLE_EMERGENT_OVERLAY="true"
yarn dev
```

Open **http://localhost:3000**. Check the API: http://localhost:8001/api/ and
http://localhost:8001/docs (interactive API docs).

## 6. Production build

```powershell
cd frontend
yarn build            # output: frontend\dist
yarn preview          # local check of the built site
```

Host `frontend\dist` on any static host (Netlify, Vercel, Nginx, IIS) and route `/api/*` to the
backend (`python -m uvicorn server:app --host 0.0.0.0 --port 8001`). Set `CORS_ORIGINS` to your
site's address.

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| `python` opens the Microsoft Store | Reinstall Python with "Add to PATH", or disable *App execution aliases* for python in Windows settings |
| `Activate.ps1 cannot be loaded because running scripts is disabled` | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use `backend\.venv\Scripts\activate.bat` in cmd |
| `ModuleNotFoundError: No module named 'lib'` | Start uvicorn **from inside** `backend\` (`cd backend` first) |
| `ServerSelectionTimeoutError` / Mongo connection refused | MongoDB service not running (`services.msc` → MongoDB → Start) or Atlas IP not allowed |
| Website shows "Clerk is not configured" / sign-in missing | Put your own `CLERK_PUBLISHABLE_KEY` + `CLERK_SECRET_KEY` in `backend\.env`, restart the backend |
| Every API call returns 401 | You are signed out, or the Clerk keys belong to a different Clerk app |
| `/api` calls fail with ECONNREFUSED in the Vite window | Backend not running on port 8001 |
| Port 3000 / 8001 already in use | `netstat -ano | findstr :8001` then `taskkill /PID <pid> /F` |
| `yarn install` fails downloading `@emergentbase/*` | Needs internet access to assets.emergent.sh; retry, or remove those two lines from `package.json` and the `visualEdits`/overlay lines in `vite.config.ts` |
| Place search says "temporarily unavailable" | Public OpenStreetMap servers are rate-limited (1 request/s) — wait and retry, or add a Google Maps server key |
| Map is grey with Google key | Key restricted to other websites — add `http://localhost:3000/*` to the key's website restrictions |
| Long paths error during `yarn install` | Enable long paths: `git config --system core.longpaths true` and/or Windows "LongPathsEnabled" |
