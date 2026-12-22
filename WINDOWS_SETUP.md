# Windows setup — TRAVEL WITH SHARE

Run every command in **PowerShell** opened in the `travel-with-share` folder
(Shift + right-click the folder → "Open in Terminal").

## 1. Install tools (one time)

| Tool | Version | Get it |
|---|---|---|
| Node.js | 22 LTS or newer | https://nodejs.org (tick "Add to PATH") |
| Yarn 1 | 1.22 | after Node: `npm install -g yarn` |
| Python | 3.11 or 3.12 | https://www.python.org/downloads/windows/ — tick **"Add python.exe to PATH"** |
| MongoDB | 6 or newer | Local: https://www.mongodb.com/try/download/community (install as a Windows Service, optionally with Compass) — or free cloud: MongoDB Atlas |
| Android (phone app) | — | Expo Go app on your phone; for local APK/AAB builds Android Studio + JDK 17 (ANDROID_BUILD.md) |

Check: `node -v` · `yarn -v` · `python --version`

## 2. Install the project (one time)

Automatic: `powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1`

Manual:
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r ..\configuration\requirements-windows.txt
copy ..\configuration\backend.env.example .env
cd ..\frontend
yarn install
copy ..\configuration\frontend.env.example .env
cd ..\mobile
yarn install
copy ..\configuration\mobile.env.example .env
cd ..
```
`configuration\requirements-windows.txt` lists exactly what the backend imports. The original
`backend\requirements.txt` is kept unchanged; it also lists workspace tools (`jq`,
`emergentintegrations`) that the app does not use and that do not install on plain Windows.

## 3. Environment variables

`backend\.env` (required lines):
```dotenv
MONGO_URL=mongodb://localhost:27017
DB_NAME=travel_with_share
CORS_ORIGINS=http://localhost:3000
CLERK_PUBLISHABLE_KEY=pk_test_...     # your Clerk app → API keys
CLERK_SECRET_KEY=sk_test_...
GOOGLE_OAUTH_CLIENT_IDS=...           # phone-app Google sign-in (ANDROID_BUILD.md)
APP_TZ=Asia/Kolkata
```
Clerk: dashboard.clerk.com → Create application → enable **Email** and **Google** → API keys.
Development instances allow `http://localhost:3000` automatically.

`frontend\.env`: only `VITE_GOOGLE_MAPS_BROWSER_API_KEY` (optional). `mobile\.env`: see ANDROID_BUILD.md.

## 4. Database

Local MongoDB service: nothing to configure. Atlas: create a free cluster → Database Access (user)
→ Network Access (your IP) → Connect → Drivers → paste the `mongodb+srv://...` string as `MONGO_URL`.

```powershell
backend\.venv\Scripts\python.exe database\init_db.py          # collections + indexes
backend\.venv\Scripts\python.exe database\seed_dev_data.py    # optional sample rides (backend must be running)
```

## 5. Start everything

Double-click `scripts\start-all.bat`, or in separate windows:
```powershell
# backend — http://localhost:8001 (docs: /docs)
cd backend; .\.venv\Scripts\Activate.ps1; python -m uvicorn server:app --reload --host 0.0.0.0 --port 8001
# website — http://localhost:3000
cd frontend; yarn dev
# phone app — scan the QR code with Expo Go
cd mobile; npx expo start
```
Sign in on the website, publish a ride with one account, then search and tap "Can I Join You?"
with another account (e.g. a second browser profile or the phone app).

## 6. Production build of the website
```powershell
cd frontend; yarn build; yarn preview
```
Host `frontend\dist` (Netlify, Vercel, Nginx, IIS…), route `/api/*` to the backend, set
`CORS_ORIGINS` to your site address, and use Clerk **production** keys.

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| `python` opens the Microsoft Store | Reinstall Python with "Add to PATH", or turn off the python *App execution aliases* in Windows settings |
| `Activate.ps1 cannot be loaded` | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use `.venv\Scripts\activate.bat` in cmd |
| `ModuleNotFoundError: No module named 'lib'` | Start uvicorn **inside** `backend\` |
| `ServerSelectionTimeoutError` | MongoDB not running (`services.msc` → MongoDB → Start) or Atlas IP not allowed |
| Website shows no sign-in / "Clerk is not configured" | Put your Clerk keys in `backend\.env`, restart the backend |
| Every API call returns 401 | Signed out, or Clerk keys from a different Clerk app |
| Vite shows `ECONNREFUSED` for `/api` | Backend not running on port 8001 |
| Phone app can't reach the backend | `mobile\.env` must use the laptop's LAN IP (`ipconfig`), backend started with `--host 0.0.0.0`, allow port 8001 in Windows Firewall (or use `npx expo start --tunnel`) |
| Phone Google sign-in returns 503 | `GOOGLE_OAUTH_CLIENT_IDS` empty in `backend\.env` |
| Port in use | `netstat -ano \| findstr :8001` → `taskkill /PID <pid> /F` |
| Place search "temporarily unavailable" | Public OpenStreetMap is rate-limited (1 request/s) — wait, or add a Google Maps server key |
| Long-path errors during `yarn install` | Enable Windows long paths (`LongPathsEnabled`) and/or move the folder closer to the drive root |
