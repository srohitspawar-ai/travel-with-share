# TRAVEL WITH SHARE — complete source code

Ride discovery and sharing for India (INR). Search rides other travellers already published
(e.g. Pune → Mumbai), see the driver, route, date, time, seats and expected sharing cost, and ask
**"Can I Join You? / तुमच्यासोबत येऊ का?"** — no cab booking or car needed. The publisher (own car,
booked cab, or optional planned cab) accepts or rejects; then both chat in the app, agree pickup and a
fair fare split, and share phone numbers **only by mutual consent**. Travellers can also broadcast a
trip and get matched by destination radius, pickup radius, road-route overlap, direction and detour.
Website + Android app, same backend and database.

This is the **actual current source code** (exported 21 December 2026). It runs fully on your own
machine and your own accounts — **no Emergent hosting or Emergent services are required.**

## Folder structure

| Path | Contents |
|---|---|
| `frontend/` | Website — React 19, TypeScript, Vite 7, Tailwind CSS v4, shadcn/ui (`src/pages`, `src/components`, `src/lib`, `public/`), `package.json`, `yarn.lock` |
| `backend/` | API — Python FastAPI (`server.py`, `routers/`, `models/`, `lib/`, `clerk_auth.py`, `tests/`), `requirements.txt` |
| `mobile/` | Android (and iOS) app — Expo SDK 58 / React Native, expo-router (`src/app`, `src/components`, `src/lib`), `app.json`, `app.config.js`, `eas.json`, `package.json`, `yarn.lock`, store listing in `store/` |
| `database/` | `init_db.py` (all collections + indexes, from the real backend code), `seed_dev_data.py` (optional sample rides through the real API) |
| `configuration/` | `backend.env.example`, `frontend.env.example`, `mobile.env.example`, `requirements-windows.txt` |
| `scripts/` | Windows: `setup-windows.ps1`, `start-backend.bat`, `start-frontend.bat`, `start-mobile.bat`, `start-all.bat` |
| `public/`, `assets/` | Copies of every image: website icons, app icon / splash / adaptive icons, Play Store artwork + screenshots (originals stay in `frontend/public`, `mobile/assets`, `mobile/store`) |
| `docs/` | Living app spec (`SPEC.md`), design guidelines, build plan, export manifest |
| `tests/` | Playwright end-to-end harness |
| `WINDOWS_SETUP.md` | Step-by-step local setup on Windows (database, backend, website, phone) |
| `ANDROID_BUILD.md` | Run the phone app; build **APK** and **AAB** (Expo cloud or local Gradle); signing; push |
| `DATABASE_SETUP.md` | MongoDB collections, fields, indexes, recreate the database |
| `API_DOCUMENTATION.md` | Every endpoint + every integration (status, keys, where to get them) |
| `.env.example` | Every environment variable name |

## Quick start (Windows, PowerShell in this folder)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1   # one time: venv, packages, .env files
notepad backend\.env                                                  # MONGO_URL, DB_NAME, Clerk keys
backend\.venv\Scripts\python.exe database\init_db.py                  # collections + indexes
scripts\start-all.bat                                                 # backend :8001 + website :3000
scripts\start-mobile.bat                                              # phone app (Expo Go QR code)
```

Open http://localhost:3000 · API docs http://localhost:8001/docs

## Company portal

The team's own website at `/admin` (employees: `/support`): customers, help, reports, employees, departments and access management.

- [Plan and status](docs/company/PLAN.md)
- [Who can do what, and the first CEO](docs/company/ACCESS.md)
- [Database](docs/company/DATABASE.md)
- [Running it, Docker, tests](docs/company/DEPLOYMENT.md)

## Run commands

| | Development | Production |
|---|---|---|
| Backend | `cd backend` → `python -m uvicorn server:app --reload --host 0.0.0.0 --port 8001` | `python -m uvicorn server:app --host 0.0.0.0 --port 8001 --workers 2` behind HTTPS |
| Website | `cd frontend` → `yarn dev` (proxies `/api` → `localhost:8001`) | `yarn build` → host `frontend/dist`, route `/api/*` to the backend |
| Phone app | `cd mobile` → `npx expo start` | APK / AAB — see ANDROID_BUILD.md |
| Checks | `cd frontend` → `yarn typecheck` · `cd mobile` → `npx tsc --noEmit` | |

Start the backend **from inside `backend/`** — it imports `lib`, `models`, `routers` as top-level packages.

## Your accounts (all have free tiers)

| Needed for | Service | Env vars |
|---|---|---|
| Database | MongoDB Community (local) or MongoDB Atlas | `MONGO_URL`, `DB_NAME` |
| Website sign-in | Clerk (dashboard.clerk.com) | `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` |
| Phone-app Google sign-in | Google Cloud OAuth client IDs | `GOOGLE_OAUTH_CLIENT_IDS` (backend), `EXPO_PUBLIC_GOOGLE_*` (mobile) |
| Android builds + push | Expo (expo.dev) + Firebase (FCM) | — / optional `EXPO_ACCESS_TOKEN` |
| Maps | OpenStreetMap — no account | optional Google Maps keys |

## Integration status (details in API_DOCUMENTATION.md)

| Integration | Status |
|---|---|
| MongoDB | Working |
| Website sign-in — Clerk (email/password + Google) | Working with your own Clerk keys |
| Phone Google sign-in — your own OAuth client | Implemented; server verification tested; real login needs your client IDs |
| OpenStreetMap search + routing | Working, free, no key (public servers are rate-limited) |
| Google Maps | Optional — code complete, off until keys are added (falls back to OpenStreetMap) |
| Expo push notifications | Implemented, tested against Expo's API; Android delivery needs FCM credentials in your Expo project |
| Live flight status (AeroDataBox) | Optional — off until a RapidAPI key is added; manual entry works |
| Alerts, chat, ratings, contact sharing | Working (HTTP polling every 5–30 s; no WebSocket) |
| Payments, AI, email | Not implemented |
| Ola / Uber / Rapido booking | Not possible (no public APIs) — booking is optional; users book in those apps and enter the fare |
