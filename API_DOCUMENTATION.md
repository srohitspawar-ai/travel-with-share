# API & integrations — TRAVEL WITH SHARE

Base URL: `http://localhost:8001/api` (development). Interactive docs: `http://localhost:8001/docs`.
Authentication: send `Authorization: Bearer <token>` — either a **Clerk session JWT** (website)
or an **opaque phone-app session token** from `POST /api/auth/session`. Both map to one account
(`users` collection, linked by email). Endpoints marked *public* need no token.

## 1. Endpoints

### Rides (`backend/routers/rides.py`)
| Method | Path | Purpose |
|---|---|---|
| POST | `/rides` | Broadcast a ride (participation: `will_book` / `booked` / `join` / `own_car`, pickup, destination, departure, seats, fares, radii, women-only, arrival mode) — computes the road route |
| GET | `/rides/mine` | My broadcasts |
| GET | `/rides/open?kind=all\|organisers\|joiners` | Open broadcasts by others (women-only hidden from non-women) |
| GET | `/rides/{ride_id}` | One ride |
| GET | `/rides/{ride_id}/public` | *public* — share-link view (no user ids) |
| PATCH | `/rides/{ride_id}` | Update preferences / complete / cancel (cancel releases seats) |
| POST | `/rides/{ride_id}/booked` | Planned cab is now booked — recalculates agreed fares from the real fare |
| GET | `/rides/{ride_id}/matches?dest_radius_m&pickup_radius_m&max_detour_km&time_window_min` | Smart matching: destination & pickup radius (100 m–20 km), route overlap, direction, detour, time window, score |

### Connections — requests, agreement, chat, ratings (`backend/routers/connections.py`)
| Method | Path | Purpose |
|---|---|---|
| POST | `/connections` | Request to share (my ride → their ride) |
| POST | `/connections/interest` | "I'm Interested – Let's Go Together" (auto-creates a matching ride if needed) |
| GET | `/connections?box=all\|incoming\|outgoing` | My requests |
| GET | `/connections/{id}` | One request |
| POST | `/connections/{id}/accept` · `/decline` · `/cancel` | Mutual acceptance / cancel (cancel releases seats) |
| POST | `/connections/{id}/pickup` · `/pickup/agree` | Suggest + agree the pickup point |
| POST | `/connections/{id}/fare` · `/fare/agree` | Propose + agree the fare split (choose who books); both agreements confirm the journey and reserve seats |
| GET | `/connections/{id}/co-riders` | Already-confirmed co-riders (group split) |
| GET/POST | `/connections/{id}/messages` | Chat (after acceptance) |
| POST | `/connections/{id}/rating` | 1–5 stars once per person after confirmation |

### Fare, geo, travel
| Method | Path | Purpose |
|---|---|---|
| POST | `/fare/calculate` | Fair split: by distance or equal, tolls, fuel/km, extra route distance, waiting charges (INR, multi-currency ready) |
| GET | `/fare/estimate?distance_km&duration_min&provider` | Editable cab-fare estimate for planned cabs |
| GET | `/geo/provider` | *public* — `google` or `openstreetmap` |
| GET | `/geo/search?q&lat&lng` | Place search |
| GET | `/geo/reverse?lat&lng` | Address of a map point |
| GET | `/geo/route?from_lat&from_lng&to_lat&to_lng` | Road route (distance, duration, geometry) |
| GET | `/travel/flight-status?flight&date` | Live flight arrival (needs RapidAPI key) |

### Account, profile, alerts, auth, push
| Method | Path | Purpose |
|---|---|---|
| GET/PUT | `/me/profile` | Self-declared gender (women-only rides) |
| GET | `/users/{user_id}/rating` | Rating summary |
| POST | `/me/delete-account` | Account deletion (soft: cancels open items, anonymises, deletes Clerk login) |
| GET | `/notifications` · POST `/notifications/read-all` · POST `/notifications/{id}/read` | In-app alerts |
| GET | `/clerk/config` | *public* — Clerk publishable key for the website |
| POST | `/auth/session` · GET `/auth/me` · POST `/auth/logout` | Phone-app Google sign-in session |
| POST | `/register-push` | Register a phone for push |
| GET/POST | `/` and `/status` | Health check (template) |

Real-time: **no WebSocket**. Chat refreshes every 5 s, alerts every 15 s, rides every 20–30 s.

## 2. External integrations

| Integration | Code | Status | Credentials (env var) | Where to get them |
|---|---|---|---|---|
| **MongoDB** | `backend/lib/db.py` | ✅ Working | `MONGO_URL`, `DB_NAME` | Local MongoDB or MongoDB Atlas |
| **Clerk** — website sign-in (email + password, Google) | `backend/clerk_auth.py`, `frontend/src/components/auth/ClerkAuthProvider.tsx`, `pages/AuthPages.tsx` | ✅ Working on Emergent (Emergent-managed Clerk app). **Locally you need your own Clerk app** — the Emergent keys are not exported | `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | https://dashboard.clerk.com → create application → enable Email + Google → API Keys. Add `http://localhost:3000` to allowed origins |
| **Emergent Google sign-in** (phone app only) | `backend/routers/auth_mobile.py`, `lib/identity.py` | ✅ Works through Emergent's hosted service (`auth.emergentagent.com`, `api.emergent.sh`) — no key. If that service is unavailable off-platform, switch the phone app to your own Google OAuth | none | — |
| **OpenStreetMap Nominatim** (search, reverse) + **OSRM** (routes) | `backend/lib/osm.py`, Leaflet in `frontend/src/components/MapView.tsx` | ✅ Working, free public servers (rate-limited, not for heavy commercial traffic) | optional `NOMINATIM_URL`, `OSRM_URL` (self-hosted) | — |
| **Google Maps Platform** — Places Text Search (New), Geocoding, Routes, Maps JavaScript, Maps SDK for Android | `backend/lib/gmaps.py`, `frontend/src/components/GoogleMapView.tsx`, `mobile/src/components/GoogleNativeMap.tsx`, `mobile/app.config.js` | ⚠️ Code complete, **inactive — keys not added**. Falls back to OpenStreetMap automatically | `GOOGLE_MAPS_SERVER_API_KEY` (backend, secret), `VITE_GOOGLE_MAPS_BROWSER_API_KEY` (frontend, restrict to your sites), `GOOGLE_MAPS_ANDROID_API_KEY` (phone build, restrict to `com.travelwithshare.app` + SHA-1) | https://console.cloud.google.com → enable the 5 APIs → Credentials → API key ×3 (billing required) |
| **AeroDataBox** live flight status | `backend/routers/travel.py` | ⚠️ Code complete, **inactive — key not added**. Manual flight/train entry works | `RAPIDAPI_KEY`, optional `RAPIDAPI_HOST` (default `aerodatabox.p.rapidapi.com`) | https://rapidapi.com/aedbx-aedbx/api/aerodatabox → subscribe → copy key |
| **Phone push notifications** (Emergent relay → FCM/APNs) | `backend/routers/push.py`, `lib/notify.py`, `mobile/src/lib/push.ts` | ⚠️ Works only on Emergent hosting (key is managed there) **and** needs Firebase `google-services.json` in the phone build. Off-platform: replace with Firebase Admin / Expo push | `EMERGENT_PUSH_KEY` | Emergent-managed |
| **Expo EAS Build** (phone app builds) | `mobile/eas.json` | ✅ Used to build the Android app | `EXPO_TOKEN` (CI only) | https://expo.dev → Account settings → Access tokens |
| Payments | — | ❌ Not implemented | — | — |
| AI / LLM | — | ❌ Not implemented | — | — |
| Email | — | ❌ Not implemented | — | — |

Never commit real keys. `.env` files are git-ignored; use `.env.example` / `configuration/*.env.example` as templates.

## 3. Known limitations / incomplete

- No live booking with Ola / Uber / Rapido (no public APIs) — users book in those apps and enter the fare.
- No in-app payments; no WebSocket (polling); no email notifications.
- Google Maps and live flight status are inactive until keys are added.
- Women-only gender is self-declared, not ID-verified.
- Public OpenStreetMap servers are rate-limited; use Google keys or self-hosted Nominatim/OSRM for production scale.
