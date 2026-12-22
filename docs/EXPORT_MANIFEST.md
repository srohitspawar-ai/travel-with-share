# Export manifest — TRAVEL WITH SHARE (exported 21 December 2026)

Source: the live Emergent workspace (`/app`). Files were copied unchanged; folders keep their
original structure. Added for the export only: README.md, WINDOWS_SETUP.md, API_DOCUMENTATION.md,
DATABASE_SETUP.md, .env.example, configuration/*, database/*, scripts/*, docs/EXPORT_MANIFEST.md,
and `.env.example` copies inside frontend/, backend/, mobile/. `public/` and `assets/` are copies of
the original asset folders (originals remain in `frontend/public`, `mobile/assets`, `mobile/store`).

## Excluded (and why)

| Excluded | Reason |
|---|---|
| `backend/.env`, `frontend/.env`, `mobile/.env` | Real secrets / environment values (Clerk keys, database address, Expo/Google keys). Templates provided instead |
| `node_modules/` (frontend, mobile, tests) | Downloaded libraries — recreated by `yarn install` from package.json + yarn.lock |
| `__pycache__/`, `.pytest_cache/`, `*.pyc` | Python caches |
| `frontend/dist/`, `mobile/.expo/` | Build output / local caches |
| `.git/` | Version-control internals of the workspace |
| `.emergent/` | Emergent platform internals (preview tooling, cron watcher, test reports) |
| `memory/test_credentials.md`, `auth_testing.md` | Internal test-account notes for the Emergent testing agent |
| Production database contents | Real user data — never exported |
| Fonts as files | Fonts come from `@fontsource` npm packages listed in package.json (installed by yarn) |

No mock code replaces any implemented feature.
