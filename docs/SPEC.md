# SPEC — TRAVEL WITH SHARE

Commercial, destination-based ride-sharing web app (mobile-first, Android/iPhone browsers).
NOT taxi booking: travellers broadcast rides they are already taking (own car, or a cab
they booked themselves on Ola / Uber / Rapido) and get matched with others heading the
same way. Currency INR (₹) throughout; currency code stored on every ride/connection/fare
so other markets can be added (lib/fare.py MINOR_UNITS, lib/format.ts CURRENCY_LOCALE).

Stack note: user originally asked for React Native + Spring Boot + PostgreSQL/PostGIS; this
workspace runs React (Vite) + FastAPI + MongoDB — user chose "working app on this stack".
MongoDB 2dsphere indexes replace PostGIS for radius search.

## Auth
Emergent-managed Clerk (email+password, Google). Every app route except `/`(landing when
signed out), `/calculator`, `/sign-in`, `/sign-up` requires sign-in. Backend routes use
`require_user` (Bearer token). No roles/admin. Data keyed by Clerk user id.

## Data model (Mongo)
- `rides`: id, owner_id, owner_name, mode(own_car|ola|uber|rapido), pickup/destination
  {label, place_type(airport|railway|bus_stop|home|office|other), point{lat,lng}},
  pickup_geo/destination_geo (GeoJSON, 2dsphere), departure_at (UTC), seats_total,
  seats_available, booked_fare (cab) | fuel_cost_per_km (own car), vehicle_note,
  preferences{dest_radius_m 100–20000, pickup_radius_m 100–20000, max_detour_km,
  time_window_min}, route{distance_km, duration_min, geometry[[lng,lat]], source osrm|estimate},
  status active|full|completed|cancelled, currency.
- `connections`: requester (from_ride) → host (to_ride) with ride summaries, match
  breakdown snapshot, status pending→accepted→confirmed (or declined/cancelled),
  fare_proposal{input,result,proposed_by,...}, fare_agreed_by[user ids].

## Matching (lib/matching.py)
Mongo query: other users' active rides with seats, departure within ±time_window,
destination within dest radius AND pickup within pickup radius ($geoWithin centerSphere).
Then per candidate: route overlap (coverage of the shorter road route by the longer, 400 m
tolerance, resampled by distance), direction (bearing diff ≤ 75° gate), shared-trip
detour (best of 4 pickup/drop orders, haversine×1.3 estimate, ≤ max_detour gate).
Score = 40·overlap + 30·dest proximity + 20·pickup proximity + 10·detour fit.

## Fare (lib/fare.py)
Base = booked cab fare, or km × fuel cost (own car). Trip fare + tolls split by distance
(or equally); extra route distance × rate charged to whoever caused the detour; waiting
min × rate charged to whoever was waited for (else everyone). Computed in paise with
largest-remainder so shares sum exactly to the total.
Agreement: either party proposes (resets agreement to proposer only); other agrees →
status confirmed and host ride seats_available −1 (full at 0). Cancel of a confirmed
connection gives the seat back.

## API (all under /api)
GET /clerk/config · POST /rides · GET /rides/mine · GET /rides/open · GET /rides/{id} ·
PATCH /rides/{id} · GET /rides/{id}/matches?dest_radius_m&pickup_radius_m&max_detour_km&time_window_min ·
POST /connections · GET /connections?box=incoming|outgoing|all · GET /connections/{id} ·
POST /connections/{id}/accept|decline|cancel · POST /connections/{id}/fare ·
POST /connections/{id}/fare/agree · POST /fare/calculate (public) ·
GET /geo/search · GET /geo/reverse · GET /geo/route

## External services (no keys needed now — see limits)
- OpenStreetMap tiles (tile.openstreetmap.org), Nominatim place search, OSRM public routing.
  Free community servers, rate-limited (Nominatim 1 req/s enforced server-side + cache);
  NOT licensed for heavy commercial traffic. Production: set NOMINATIM_URL / OSRM_URL to
  self-hosted or paid instances; swap tile URL in components/MapView.tsx.
- Ola / Uber / Rapido: NO integration (no public booking APIs) — users enter booked fare.

## Frontend routes
/ (Explore / landing) · /broadcast · /matches?ride= · /requests · /requests/:id (fare
agreement) · /calculator · /my-rides · /sign-in/* · /sign-up/*. Bottom nav: Explore,
Broadcast, Matches, Requests, Fare Split.

## Seed data
None — database starts empty (no fake rides). Test users are created on demand (see
memory/test_credentials.md).

## Iteration 2 features
- **In-app chat**: `messages` collection; GET/POST /api/connections/{id}/messages (participants
  only, open once accepted/confirmed). ChatPanel on /requests/:id polls every 5 s.
- **Group fare split**: GET /api/connections/{id}/co-riders lists travellers already confirmed
  on the same host ride; the fare proposal pre-fills them as passengers (max 7).
- **Airport / station arrival mode**: ride `arrival{kind flight|train, number, arrival_at,
  source manual|live, status}` + `visible_from` = arrival time (hidden from others' matches
  and Explore until then). Departure = arrival + exit buffer. Released lazily
  (lib/notify.release_due_rides, called from /notifications, /rides/open, /matches) with a
  "Your ride is now live" alert + match announcements. Live flight status:
  GET /api/travel/flight-status?flight&date → AeroDataBox via RapidAPI (env RAPIDAPI_KEY,
  optional RAPIDAPI_HOST); 503 with a clear message when the key is not set. Trains manual.
- **In-app alerts**: `notifications` collection; GET /api/notifications (unread + 50 latest),
  POST /notifications/read-all, /notifications/{id}/read. Created for new matches (both sides,
  on broadcast/release), requests, accept/decline, fare proposals, confirmations,
  cancellations and chat messages. Bell in header polls every 15 s.
- Matching also requires ≥ 30% route overlap and respects the other traveller's own radii,
  detour and time window; cancelling a joiner's ride returns the host's seat.

## Iteration 3 — ride participation modes (core)
Ride.participation: `will_book` (planning to book a cab — shown as "Planned cab · not booked
yet", carries `estimated_fare`), `booked` (cab already booked, `booked_fare`), `join` (no
vehicle; seats_total = seats needed), `own_car` (fuel_cost_per_km). Ride.mode = provider
(ola|uber|rapido|other|undecided|none|own_car).
- Pairing (lib/matching.compatible_participations): join ↔ {will_book, booked, own_car};
  booked/own_car ↔ {will_book, join}; will_book ↔ anyone. Enforced in matching query and
  POST /connections (400 otherwise).
- POST /api/connections/interest = "I'm Interested – Let's Go Together" from any broadcast;
  without from_ride_id it auto-creates the user's mirror ride (join, or will_book when the
  broadcast is a joiner).
- Agreement: accept → chat → pickup point (POST /connections/{id}/pickup, /pickup/agree) +
  fare (POST /fare with `booker` "host"|"requester" — required only when both are will_book;
  /fare/agree). Confirmed only when BOTH fare and pickup are agreed by both (_maybe_confirm).
  Fare for a planned cab is forced `fare_is_estimate=true`.
- Seats (lib/seats.py): vehicle ride (booked/own_car/the booker's planned ride) loses
  party_size seats (joiner's seats_total); passenger ride → full. Cancel reverses.
- POST /api/rides/{id}/booked {mode, booked_fare}: planner marks the cab booked → participation
  booked; partners alerted. Confirmed journeys with a planned cab still say "Cab not booked yet".
- GET /api/fare/estimate?distance_km&duration_min&provider&rate_per_km: indicative estimate
  (base + per-km + per-min), editable in the broadcast form; never presented as a booking.
- GET /api/rides/open?kind=organisers|joiners: Explore filter. Broadcast cards show invitation
  text ("Who wants to join me? …" / "Where are you going? …").
Backend scenario test: `python backend/tests/modes_smoke.py` (cleans up after itself).

## Iteration 4
- **Booked fare update**: POST /rides/{id}/booked recalculates every accepted/confirmed
  connection whose vehicle is this ride and whose fare was an estimate: new FareResult from the
  real fare, `previous_total` + `auto_updated` kept on fare_proposal (shown on /requests/:id).
- **Women-only rides**: `profiles` {user_id, gender female|male|other|undisclosed} —
  self-declared, NOT ID-verified (GET/PUT /api/me/profile; set in My rides). Ride.women_only +
  Ride.owner_gender (copied at broadcast, synced on profile change). Only women may broadcast
  (400), see (/rides/open, GET /rides/{id} 404), match (lib/matching.gender_filter) or request
  (403) women-only rides; a woman's women-only ride only matches women.
- **Ratings**: `ratings` {connection_id, rater_id, ratee_id, stars 1–5, comment}; POST
  /connections/{id}/rating once per person, only when confirmed (409 otherwise);
  Connection.rated_by; GET /users/{id}/rating; Ride.owner_rating/_count computed on
  open/matches/get responses.
- **Shareable link**: /ride/:id public page (GET /api/rides/{id}/public, no auth, no user ids,
  hidden while an arrival ride is scheduled) with invitation text; signed-out visitors sign in
  and return; WhatsApp share via wa.me + copy link on My rides and Matches.
Scenario test: `python backend/tests/features4_smoke.py`.

## Sign-in methods
Emergent-managed Clerk: email (password) + Google ("Continue with Google" on /sign-in and /sign-up). Changing methods = re-run clerk_init.

## Play Store release prep
- mobile/app.json: package com.travelwithshare.app, version 1.0.0 / versionCode 1, dark adaptive
  icon (assets/images/android-icon-*.png, drawn in code), splash (splash-icon.png on #090D14),
  location permission only, https deep links for /ride/*.
- mobile/eas.json: `preview` (APK) and `production` (AAB) builds point EXPO_PUBLIC_BACKEND_URL at
  https://rate-limit-resolve.emergent.host (travelwithshere.com does not resolve yet — new build
  needed when a custom domain is connected). Store artwork: mobile/store/ (512 icon, 1024x500 banner).
- Push on Android also needs google-services.json (Firebase) + android.googleServicesFile.
- Google Play policy pieces: public /privacy page (web) and account deletion:
  POST /api/me/delete-account (signed-in; soft delete — cancels open rides/requests with seat
  release + alert to the other traveller, anonymises names/messages/comments, marks alerts and
  users doc deleted, expires sessions, unlinks email, deletes the Clerk login). Buttons: web My
  rides (dialog) and app My rides (confirm alert).
- EAS project @srohitspawar/travel-with-share (projectId 828714b1-…, owner in app.json). EXPO_TOKEN
  is a saved secret; builds run with `EAS_NO_VCS=1 npx eas-cli build -p android --profile <preview|production> --non-interactive`
  (mobile/.easignore). Signing keystore generated & stored by Expo (remote credentials).
  Build 1.0.0 (versionCode 1): production .aab + preview .apk finished 2026-12-21. Bump versionCode for each upload.
- Store listing text + data-safety answers: mobile/store/listing.md; screenshots: mobile/store/screenshots/.

## Google Maps (user's own keys — NOT added yet; app runs on OpenStreetMap until then)
- Server: lib/gmaps.py (Places Text Search New, Geocoding, Routes computeRoutes TRAFFIC_UNAWARE,
  polyline decoded to [[lng,lat]]) used by lib/osm.search_places/reverse_place/road_route when
  GOOGLE_MAPS_SERVER_API_KEY is set; any Google error falls back to Nominatim/OSRM. RouteInfo.source
  adds "google". GET /api/geo/provider -> {"provider": "google"|"openstreetmap"} (public).
- Web: components/GoogleMapView.tsx (@vis.gl/react-google-maps, dark styles, imperative
  Circle/Polyline/Marker) when VITE_GOOGLE_MAPS_BROWSER_API_KEY is set at build; else Leaflet.
  MapView root carries data-map-provider.
- Phone: components/GoogleNativeMap.tsx (react-native-maps PROVIDER_GOOGLE) on Android in Expo Go
  or when built with GOOGLE_MAPS_ANDROID_API_KEY (mobile/app.config.js injects it into the
  react-native-maps plugin + extra.googleMapsNative); .web.tsx stub; otherwise WebView/Leaflet.
  Android key must be restricted to com.travelwithshare.app + the EAS signing SHA-1 (and Play App
  Signing SHA-1). Needs a new EAS build after the key is set (eas env / build env).

## Ride discovery — "Can I Join You? / तुमच्यासोबत येऊ का?" (search first, no booking or car needed)
- Home ("/" web, "index" tab phone) = Find a ride: From, To, optional date, seats, search radius (2–50 km).
  Explore moved to /explore; Matches still routed (no tab on phone). Tabs: Find a ride · Publish · Requests · Explore · (Fare Split web / My rides phone).
- GET /api/rides/search?from_lat&from_lng&to_lat&to_lng[&date=YYYY-MM-DD (APP_TZ day)][&from_radius_km=10&to_radius_km=10&seats=1]
  (auth). Published rides only: participation will_book/booked/own_car, active, seats_available>=seats, not mine,
  visible, women-only hidden from non-women. Match = origin and destination within radius of the ride's start/end OR its
  resampled road route, in order (origin before destination). Returns RideSearchResult {ride (with rating), from_km,
  to_km, on_the_way (joins/leaves ≥3 km from start/end), share_cost_per_seat = (booked_fare | estimated_fare |
  fuel_cost_per_km×km) ÷ (owner + already-seated + requested seats), cost_basis, my_request_id/status}.
- Join = POST /api/connections/interest with optional pickup, destination, seats (join entry gets the searcher's own
  places + seats; 409 if more seats than left). Publisher alert: "<name> asks: Can I join you? / तुमच्यासोबत येऊ का?".
  Accept/decline, chat after acceptance, fare/pickup agreement unchanged.
- Contact sharing: collection contact_offers {connection_id, user_id, name, phone|null, withdrawn_at} (unique
  connection_id+user_id). GET/PUT/DELETE /api/connections/{id}/contact -> ContactState {my_consent, my_phone,
  other_consented, contacts[]}. Only participants (404 otherwise); only when accepted/confirmed (409); phone validated
  (422). Numbers appear only when BOTH consented; withdraw clears the number (soft). Account deletion clears numbers.
  Notification kind "contact". Numbers never appear in Connection payloads.
- Tests: backend/tests/discovery_smoke.py (26 checks, real Clerk test users Rohit/Asha/Vikram, self-cleaning);
  helpers in tests/features4_smoke_helpers.py.
