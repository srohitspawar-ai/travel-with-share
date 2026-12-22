# API & integrations — TRAVEL WITH SHARE

Base URL (local): `http://localhost:8001/api` · interactive docs: `http://localhost:8001/docs`.
Auth header: `Authorization: Bearer <token>` — a **Clerk session JWT** (website) or an **opaque
session token** issued by `POST /api/auth/google` (phone app). Both map to one account
(`users` collection, linked by email). *Public* = no token needed.

## 1. Endpoints (all implemented — files in `backend/routers/`)

### Ride discovery & publishing (`rides.py`)
| Method | Path | Purpose |
|---|---|---|
| GET | `/rides/search?from_lat&from_lng&to_lat&to_lng[&date=YYYY-MM-DD][&from_radius_km=10][&to_radius_km=10][&seats=1]` | **Find a ride** — published rides (own car / booked cab / planned cab) whose start/end **or road route** pass near your origin and destination, in order. Returns driver, route, date/time, seats, rating, `share_cost_per_seat`, `on_the_way`, and your open request if any. No booking or vehicle needed |
| POST | `/rides` | Publish a ride (`own_car` / `booked` / `will_book` / `join`), radii, women-only, flight/train arrival mode |
| GET | `/rides/mine` · `/rides/open?kind=` · `/rides/{id}` | My rides · browse everyone · one ride |
| GET | `/rides/{id}/public` | *public* share-link view (no user ids) |
| PATCH | `/rides/{id}` | Preferences / complete / cancel (cancel releases seats) |
| POST | `/rides/{id}/booked` | Planned cab now booked → fares recalculated from the real fare |
| GET | `/rides/{id}/matches?...` | Smart matching for my broadcast: destination & pickup radius 100 m–20 km, route overlap, direction, detour, time |

### Join requests, agreement, chat, contacts, ratings (`connections.py`)
| Method | Path | Purpose |
|---|---|---|
| POST | `/connections/interest` | **"Can I Join You? / तुमच्यासोबत येऊ का?"** — body `{to_ride_id, owner_name, message?, pickup?, destination?, seats?}`; publisher is notified |
| POST | `/connections` | Request between two existing broadcasts |
| GET | `/connections?box=all\|incoming\|outgoing` · `/connections/{id}` | My requests |
| POST | `/connections/{id}/accept` · `/decline` · `/cancel` | Publisher accepts / rejects; either cancels |
| POST | `/connections/{id}/pickup` · `/pickup/agree` · `/fare` · `/fare/agree` | Agree pickup point and fare split (choose who books if a cab is planned); both agreements confirm and reserve seats |
| GET/POST | `/connections/{id}/messages` | In-app chat (after acceptance) |
| GET/PUT/DELETE | `/connections/{id}/contact` | **Phone numbers by mutual consent** — PUT `{phone}` = I agree; numbers returned only when both agreed; DELETE withdraws. Participants only, after acceptance |
| GET | `/connections/{id}/co-riders` | Confirmed co-riders (group split) |
| POST | `/connections/{id}/rating` | 1–5 stars once per person after confirmation |

### Fare, maps, travel, account, alerts, auth, push
| Method | Path | Purpose |
|---|---|---|
| POST | `/fare/calculate` · GET `/fare/estimate` | Fair split (distance / equal, tolls, fuel, extra distance, waiting) · cab estimate |
| GET | `/geo/provider` (*public*) · `/geo/search` · `/geo/reverse` · `/geo/route` | Maps provider, place search, reverse geocode, road route |
| GET | `/travel/flight-status?flight&date` | Live flight arrival (needs RapidAPI key) |
| GET/PUT | `/me/profile` · GET `/users/{id}/rating` · POST `/me/delete-account` | Profile (women-only), ratings, account deletion |
| GET | `/notifications` · POST `/notifications/read-all` · `/notifications/{id}/read` | In-app alerts |
| GET | `/clerk/config` (*public*) | Clerk publishable key for the website |
| POST | `/auth/google` | Phone sign-in with **your own Google OAuth client**: `{id_token}` verified against Google's keys + `GOOGLE_OAUTH_CLIENT_IDS` → session token |
| POST | `/auth/session` | Emergent-managed phone sign-in (only when hosted on Emergent) |
| GET | `/auth/me` · POST `/auth/logout` | Phone session |
| POST | `/register-push` | `{platform, expo_token?, device_token?}` — registers the phone for push |

Real-time: no WebSocket — chat refreshes every 5 s, alerts 15 s, search 30 s.

## 2. External integrations

| Integration | Code | Status | Env vars | Get credentials |
|---|---|---|---|---|
| **MongoDB** | `backend/lib/db.py` | ✅ Working | `MONGO_URL`, `DB_NAME` | Local MongoDB Community or MongoDB Atlas (free tier) |
| **Clerk** — website sign-in (email + password, Google) | `backend/clerk_auth.py`, `frontend/src/components/auth/` | ✅ Working — **use your own Clerk application** | `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | dashboard.clerk.com → Create application → enable Email + Google → API keys. Free tier available |
| **Google sign-in for the phone app (your own client)** | `backend/routers/auth_mobile.py` (`/auth/google`), `mobile/src/components/OwnGoogleButton.tsx` | ✅ Implemented (server verification tested; real Google login needs your client IDs) | backend `GOOGLE_OAUTH_CLIENT_IDS` (comma list of your Web + Android + iOS client IDs); mobile `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | console.cloud.google.com → APIs & Services → OAuth consent screen → Credentials → OAuth client ID: **Web application**, **Android** (package `com.travelwithshare.app` + SHA-1 of your signing key, see ANDROID_BUILD.md), iOS (optional). Free |
| **OpenStreetMap** Nominatim + OSRM | `backend/lib/osm.py`, Leaflet map | ✅ Working, free, no key (public servers are rate-limited) | optional `NOMINATIM_URL`, `OSRM_URL` | Self-host for heavy traffic |
| **Google Maps Platform** (optional, paid beyond free credit) | `backend/lib/gmaps.py`, `frontend/src/components/GoogleMapView.tsx`, `mobile/src/components/GoogleNativeMap.tsx` | ⚠️ Code complete, **off until keys are added**; falls back to OpenStreetMap | `GOOGLE_MAPS_SERVER_API_KEY`, `VITE_GOOGLE_MAPS_BROWSER_API_KEY`, `GOOGLE_MAPS_ANDROID_API_KEY` (build-time) | Google Cloud → enable Places (New), Geocoding, Routes, Maps JavaScript, Maps SDK for Android |
| **Expo push notifications** | `backend/routers/push.py`, `mobile/src/lib/push.ts` | ✅ Implemented (tested against Expo's live API) — Android delivery needs FCM credentials in your Expo project | optional `EXPO_ACCESS_TOKEN` | expo.dev → project → Credentials → Android → upload FCM V1 service-account key (Firebase console → Project settings → Service accounts) |
| **AeroDataBox** live flight status (optional, paid plan) | `backend/routers/travel.py` | ⚠️ Off until key added; manual flight/train entry works | `RAPIDAPI_KEY`, `RAPIDAPI_HOST` | rapidapi.com → AeroDataBox |
| Emergent push relay / Emergent phone sign-in | same files | Only used when hosted on Emergent (`EMERGENT_PUSH_KEY`); not needed locally | — | — |
| Payments, AI, email, WebSocket | — | ❌ Not implemented | — | — |

Ola / Uber / Rapido: no public booking API — cab booking is optional; users book in those apps and enter the fare.

Never commit real keys: `.env` files are git-ignored; templates are in `configuration/`.
