# TRAVEL WITH SHARE — complete web application export

Destination-based ride sharing: travellers broadcast where they are going (book a cab / already
booked / want to join / own car), get matched by destination & pickup radius, real road-route
overlap, direction and detour, accept each other, agree a pickup point and a fair fare split (INR),
chat, and rate each other afterwards.

This ZIP is the **actual current source code** exported from the Emergent workspace on
21 December 2026 — nothing was regenerated or replaced with demo code.

## Folder structure

| Folder / file | What it is |
|---|---|
| `frontend/` | React 19 + TypeScript + Vite 7 + Tailwind CSS v4 + shadcn/ui website (original structure, `src/pages`, `src/components`, `src/lib`, `public/`) |
| `backend/` | Python FastAPI server (original structure: `server.py`, `routers/`, `models/`, `lib/`, `clerk_auth.py`, `tests/`) |
| `public/` | Copy of `frontend/public/` (favicons, icons) for easy access — the website uses the copy inside `frontend/` |
| `assets/` | Every image in the project: website icons, app icon / splash / adaptive icons, Play Store artwork and screenshots |
| `database/` | `init_db.py` (creates all collections + indexes from the real backend code), `seed_dev_data.py` (optional sample rides through the real API) |
| `scripts/` | Windows helpers: `setup-windows.ps1`, `start-backend.bat`, `start-frontend.bat`, `start-all.bat` |
| `configuration/` | `.env` templates for backend / frontend / phone app, `requirements-windows.txt` (only the packages the code imports) |
| `docs/` | Living app spec (`SPEC.md`), design guidelines, build plan, original template notes |
| `mobile/` | The Expo (React Native) Android/iOS app that talks to the same backend — included so nothing is lost |
| `tests/` | Playwright end-to-end test harness (config + helpers) |
| `.env.example` | All environment variable names in one place (no values) |
| `WINDOWS_SETUP.md` | Step-by-step guide to run everything on a Windows laptop |
| `DATABASE_SETUP.md` | MongoDB collections, fields, indexes, how to recreate the database |
| `API_DOCUMENTATION.md` | Every API endpoint and every external integration (status, keys, where to get them) |

## Quick start (Windows)

See **WINDOWS_SETUP.md** for the full guide. Short version (PowerShell, in this folder):

```powershell
# one-time
powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1
# then edit backend\.env (MONGO_URL, DB_NAME, Clerk keys)
python database\init_db.py
# every time
scripts\start-all.bat          # backend on :8001, website on :3000
```

Open http://localhost:3000

## Run commands

| | Development | Production |
|---|---|---|
| Backend | `cd backend` then `python -m uvicorn server:app --reload --port 8001` | `python -m uvicorn server:app --host 0.0.0.0 --port 8001 --workers 2` |
| Frontend | `cd frontend` then `yarn dev` (port 3000, proxies `/api` → `localhost:8001`) | `yarn build` → static files in `frontend/dist/`; serve them and reverse-proxy `/api/*` to the backend |
| Typecheck | `cd frontend` then `yarn typecheck` | |
| Backend tests | `cd backend` then `python -m pytest` (needs a running backend + test accounts) | |

**Important:** start the backend from *inside* `backend/` (`uvicorn server:app`) — the code imports
`lib`, `models` and `routers` as top-level packages.

## Tech stack

- **Frontend:** React 19, TypeScript (strict), Vite 7, Tailwind CSS v4, shadcn/ui on Base UI,
  TanStack Query, React Router 7, motion, Leaflet/react-leaflet (OpenStreetMap),
  @vis.gl/react-google-maps (Google Maps, when the key is set), Clerk (`@clerk/react`),
  sonner toasts. Fonts: Plus Jakarta Sans, DM Sans, JetBrains Mono via `@fontsource` npm
  packages (installed by `yarn install` — no font files to copy).
- **Backend:** FastAPI, Pydantic v2, Motor (async MongoDB), httpx, PyJWT (Clerk token
  verification).
- **Database:** MongoDB 6+ (2dsphere geo indexes, TTL index for sessions).

## Integration status (details in API_DOCUMENTATION.md)

| Integration | Status |
|---|---|
| MongoDB | Working |
| Website sign-in — Clerk (email/password + Google) | Working on Emergent; locally needs **your own Clerk app keys** |
| Phone-app Google sign-in (Emergent-managed) | Works with Emergent's hosted sign-in service |
| OpenStreetMap place search (Nominatim) + road routing (OSRM) | Working, no key |
| Google Maps (map, Places search, Geocoding, Routes) | Code complete — **inactive until you add your keys** |
| Live flight status (AeroDataBox via RapidAPI) | Code complete — **inactive (no key)**; manual flight/train entry works |
| Phone push notifications (Emergent relay) | Code complete — works only on Emergent hosting + needs Firebase `google-services.json` |
| In-app alerts, chat, ratings | Working (HTTP polling every 5–15 s — there is **no WebSocket**) |
| Payments | **Not implemented** (fares are agreed and paid outside the app) |
| AI features | **Not implemented** |
| Email | **Not implemented** |
