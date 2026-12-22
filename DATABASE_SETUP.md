# Database setup — MongoDB

The app uses one MongoDB database (name from `DB_NAME`). There are **no migrations**:
collections are created on first write and every index is declared in code
(`backend/lib/db.py` → `INDEXES`) and created at backend start (`ensure_indexes`, idempotent).
Documents are validated by the Pydantic models in `backend/models/`.

## Recreate the database

1. Start MongoDB (local service or Atlas) and set `MONGO_URL` + `DB_NAME` in `backend/.env`.
2. `backend\.venv\Scripts\python.exe database\init_db.py` — creates all collections and indexes
   using the real backend code (also happens automatically when the backend starts).
3. Optional: start the backend, then `backend\.venv\Scripts\python.exe database\seed_dev_data.py`
   for sample development rides (clearly named "Sample …"; remove with `--clean`).

Connection template: see `configuration/backend.env.example`
(`mongodb://localhost:27017` or `mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net`).

## Collections

| Collection | Model (backend/models) | Key fields | Indexes |
|---|---|---|---|
| `rides` | `rides.py` → `Ride` | `id`, `owner_id`, `owner_name`, `owner_gender`, `participation` (will_book/booked/join/own_car), `mode` (ola/uber/rapido/other/undecided/own_car/none), `pickup`/`destination` {label, place_type, point{lat,lng}}, `pickup_geo`/`destination_geo` (GeoJSON Point), `route` {distance_km, duration_min, geometry[[lng,lat]], source}, `departure_at`, `visible_from`, `arrival` (flight/train), `seats_total`, `seats_available`, `booked_fare`, `estimated_fare`, `fuel_cost_per_km`, `preferences` {dest_radius_m, pickup_radius_m, max_detour_km, time_window_min}, `women_only`, `status` (active/full/completed/cancelled), timestamps | `id` unique; `pickup_geo` 2dsphere; `destination_geo` 2dsphere; `status+departure_at`; `status+visible_from`; `owner_id+departure_at` |
| `connections` | `rides.py` → `Connection` | `id`, `host_id`/`host_name`, `requester_id`/`requester_name`, `to_ride`/`from_ride` (ride summaries), `status` (pending/accepted/declined/cancelled/confirmed), `breakdown` (match metrics), `message`, `pickup_point`, `pickup_agreed_by[]`, `fare_proposal` {input, result, proposed_by, auto_updated, previous_total}, `fare_agreed_by[]`, `booker_id`, `vehicle_ride_id`, `party_size`, `rated_by[]`, `currency` | `id` unique; `host_id+updated_at`; `requester_id+updated_at`; `from_ride.id+status`; `to_ride.id+status` |
| `messages` | `rides.py` → `ChatMessage` | `id`, `connection_id`, `sender_id`, `sender_name`, `text`, `created_at` | `connection_id+created_at` |
| `notifications` | `rides.py` → `Notification` | `id`, `user_id`, `kind`, `title`, `body`, `link`, `read`, `created_at` | `user_id+created_at` |
| `ratings` | `profile.py` | `connection_id`, `rater_id`, `ratee_id`, `stars` 1–5, `comment` | `ratee_id`; `connection_id+rater_id` unique |
| `profiles` | `profile.py` → `Profile` | `user_id`, `gender` (female/male/other/undisclosed) | `user_id` unique |
| `users` | `lib/identity.py` | `user_id` (canonical id used everywhere), `email`, `name`, `picture`, `clerk_id`, `deleted_at` | `user_id` unique; `clerk_id` unique (partial); `email` unique (partial) |
| `user_sessions` | `routers/auth_mobile.py` | `session_token`, `user_id`, `expires_at` | `session_token` unique; `user_id`; `expires_at` TTL (auto-expiry) |
| `status_checks` | `server.py` | template health-check rows | `timestamp` desc |

Geo queries use the 2dsphere indexes (`$geoWithin` + `$centerSphere`) for the destination and
pickup radius search; road-route overlap, direction and detour are then computed in
`backend/lib/matching.py` and `backend/lib/geo.py`.

No production data is included in this export.
