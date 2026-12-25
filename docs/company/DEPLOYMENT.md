# Company portal: running it

It is served with the app: `/admin` for the company, `/support` for employees.

| | Development | Production |
|---|---|---|
| Database | its own, with `dev`, `test` or `demo` in the name | the real one |
| `APP_ENV` | `development` | not set, or `production` |
| Sample company | `cd backend && python manage.py seed-demo` (remove with `clear-demo`) | refused |
| Sign-in | Clerk development keys | Clerk production keys |

**Now (Vercel and Render):** merging to `main` updates both. The server makes its indexes and runs new migrations when it starts.

**Docker:** copy `backend/.env.example` to `backend/.env`, then

```
docker compose -f infrastructure/docker/docker-compose.yml up --build
```

and open http://localhost:3000. For a real server, use a managed database, HTTPS in front of the frontend container, and set `DB_NAME` and `APP_ENV=production`.

**API:** Swagger is at `/docs` and the OpenAPI file at `/openapi.json` on the backend address. The portal's parts are tagged `company`, `access management` and `admin`.

**Tests**

```
cd backend && pip install -r requirements-dev.txt && python -m pytest tests/company
cd frontend && yarn typecheck && yarn test && yarn build
```
