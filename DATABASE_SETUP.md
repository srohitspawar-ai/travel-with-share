# Database — MongoDB

One database (name from `DB_NAME`). There are **no migration files**: MongoDB creates collections on
first write, and every index is declared in code (`backend/lib/db.py` → `INDEXES`) and created at
backend start (`ensure_indexes`, idempotent). Documents are validated by the Pydantic models in
`backend/models/`. `database/init_db.py` runs the same code on demand.

## Recreate the database
1. Start MongoDB; set `MONGO_URL` + `DB_NAME` in `backend/.env`.
2. `backend\.venv\Scripts\python.exe database\init_db.py`
3. Optional sample data (backend running): `backend\.venv\Scripts\python.exe database\seed_dev_data.py`
   — two "Sample …" travellers and rides created through the real API; remove with `--clean`.

## Collections

| Collection | Defined in | Key fields | Indexes |
|---|---|---|---|
| `rides` | `models/rides.py` `Ride` | `id`, `owner_id`, `owner_name`, `participation` (own_car / booked / will_book / join), `mode`, `pickup` & `destination` {label, place_type, point{lat,lng}}, `pickup_geo` & `destination_geo` (GeoJSON), `route` {distance_km, duration_min, geometry, source}, `departure_at`, `visible_from`, `arrival`, `seats_total`, `seats_available`, `booked_fare`, `estimated_fare`, `fuel_cost_per_km`, `preferences` {dest_radius_m, pickup_radius_m, max_detour_km, time_window_min}, `women_only`, `status` (active / full / completed / cancelled) | `id` unique; `pickup_geo` 2dsphere; `destination_geo` 2dsphere; `status+departure_at`; `status+visible_from`; `owner_id+departure_at` |
| `connections` | `models/rides.py` `Connection` | join requests: `id`, `host_id/name`, `requester_id/name`, `to_ride` / `from_ride` summaries, `status` (pending / accepted / declined / cancelled / confirmed), `breakdown`, `message`, `pickup_point`, `pickup_agreed_by`, `fare_proposal`, `fare_agreed_by`, `booker_id`, `party_size`, `rated_by` | `id` unique; `host_id+updated_at`; `requester_id+updated_at`; `from_ride.id+status`; `to_ride.id+status` |
| `messages` | `models/rides.py` `ChatMessage` | `connection_id`, `sender_id`, `sender_name`, `text`, `created_at` | `connection_id+created_at` |
| `notifications` | `models/rides.py` `Notification` | `user_id`, `kind`, `title`, `body`, `link`, `read` | `user_id+created_at` |
| `contact_offers` | `routers/connections.py` | `connection_id`, `user_id`, `name`, `phone` (null after withdrawal), `withdrawn_at` — numbers shown only when both consented | `connection_id+user_id` unique |
| `ratings` | `models/profile.py` `Rating` | `connection_id`, `rater_id`, `ratee_id`, `stars`, `comment` | `ratee_id`; `connection_id+rater_id` unique |
| `profiles` | `models/profile.py` `Profile` | `user_id`, `gender` (women-only rides) | `user_id` unique |
| `users` | `lib/identity.py` | `user_id` (used everywhere), `is_admin` (owner, set by hand), `admin_role`, `staff_name`, `work_paused_at`, `stopped_at`, `email`, `name`, `picture`, `clerk_id`, `deleted_at` | `user_id` unique; `clerk_id`, `email` unique (partial) |
| `user_sessions` | `routers/auth_mobile.py` | phone sessions: `session_token`, `user_id`, `expires_at` | `session_token` unique; `user_id`; `expires_at` TTL |
| `reports` | `company/admin_routes.py` | `reporter_id`, `reported_id`, `reason`, one of `ride_id` / `connection_id` / `parcel_id`; once decided `status` = closed, `decision`, `note`, `decided_by` | `created_at`; `reported_id` |
| `help_messages` | `routers/support.py` | `user_id`, `text`, `status`, `reply`, `replied_by` | `status+created_at`; `user_id` |
| `admin_invites` | `company/admin_routes.py` | `token`, `email`, `name`, `role`, `expires_at` — a link for one new team member | `token` unique; `expires_at` TTL |
| `food_stars` | `routers/food.py` | `place_id` (OpenStreetMap number), `name`, `user_id`, `stars` 1 to 5 | `place_id+user_id` unique; `user_id+created_at` |
| `employees`, `departments`, `teams`, `roles`, `access_overrides`, `migrations`, `counters` | `company/`, `migrations/` | see [docs/company/DATABASE.md](docs/company/DATABASE.md) | |
| `admin_log` | `lib/admin.py` | `actor`, `action`, `created_at` — every admin action | `created_at` |
| `push_tokens` | `routers/push.py` | `token` (ExponentPushToken), `user_id`, `platform`, `disabled` | `token` unique; `user_id` |

Radius search uses the 2dsphere indexes (`$geoWithin` + `$centerSphere`); route overlap, direction and
detour are computed in `backend/lib/matching.py` / `lib/geo.py`; ride search along a route in
`backend/routers/rides.py` (`search_rides`). Account deletion is soft (anonymised, numbers cleared).

No production data is included in this export.
