# Synora deployment runbook

## Hosting layout

- Frontend: Vercel, project root `frontend`, framework Vite, command `npm run build`, output `dist`.
- Backend: Render web service `synora-backend`, root `backend`, command `python run.py`, health path `/api/v1/health`.
- Database: existing Supabase PostgreSQL database with pgvector enabled.
- File storage: existing private Supabase Storage bucket `synora-documents`.
- AI: Gemini API, configured only in the Render backend environment.

The Vercel rewrite in `frontend/vercel.json` sends `/api/*` to the Render service. Keep the Render hostname in this rewrite aligned with the actual service URL. Do not set `VITE_API_URL` for the Vercel build when using the rewrite; locally, Vite proxies `/api` to `http://127.0.0.1:8000`.

## Render environment

Set these values in the existing Render service dashboard. Never commit their values:

- `ENVIRONMENT=production`
- `DATABASE_URL`: Supabase Session Pooler connection string if Render cannot reach the direct database host. Use the pooler hostname/port/user displayed by Supabase Connect and URL-encode special characters in the password. Use the transaction/session pooler mode compatible with SQLAlchemy and migrations; run migrations through the session pooler when transaction pooling disallows session commands.
- `JWT_SECRET`: unique random secret, at least 32 characters.
- `CORS_ORIGINS`: JSON list containing the exact deployed Vercel production origin and any explicitly used preview origins, for example `["https://your-site.vercel.app"]`.
- `STORAGE_PROVIDER=supabase`
- `SUPABASE_URL=https://cicmhudjbrnqintajnq.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY`: backend only; never put this in Vercel or a `VITE_` variable.
- `SUPABASE_STORAGE_BUCKET=synora-documents`
- `LLM_PROVIDER=gemini`
- `GEMINI_API_KEY`: backend only.
- `GEMINI_MODEL=gemini-flash-lite-latest`
- `EMBEDDING_PROVIDER=gemini`
- `EMBEDDING_MODEL=gemini-embedding-001`
- `DEMO_LOGIN_ENABLED` and `DEMO_SEED_ENABLED`: enable only if the public demo workspace and its separate credentials are intentionally configured.
- `DEMO_MANAGER_EMAIL`, `DEMO_MANAGER_PASSWORD`, `DEMO_EMPLOYEE_EMAIL`, `DEMO_EMPLOYEE_PASSWORD`: backend only, public demo identities only; never use a developer's personal account.

Do not replace or reset the existing Supabase database. Startup runs Alembic migrations and refuses to baseline an existing unversioned schema automatically. Inspect migration state before deployment; use `alembic upgrade head` only after confirming the current database revision and a restorable backup.

## Deploy sequence

1. Confirm all intended source changes are reviewed and committed to the existing `main` branch. Keep `.env`, database files, uploads, and credentials out of the commit.
2. Verify Render's `DATABASE_URL` with the Supabase Session Pooler connection details and confirm the extension `vector` exists.
3. Apply reviewed Alembic migrations to the existing database.
4. Deploy the existing Render service and wait for `/api/v1/health` to report healthy with PostgreSQL and pgvector available.
5. Confirm the Vercel rewrite target matches Render's actual service URL and deploy the existing Vercel project with root `frontend`.
6. Verify registration/login, private project creation/listing, project archive intake, Supabase object persistence, refresh persistence, and cross-user isolation using two test accounts.
7. Verify AI status and a project-grounded query with the configured Gemini key; verify failed-provider handling without treating deterministic fallbacks as real AI output.
8. Delete only temporary test records using authorized application operations.

## Current deployment blocker

Deployment is not confirmed. At the time of the audit, no GitHub, Render, or Vercel deployment credential was available to this execution session, and outbound checks to the configured public URLs failed before an HTTP response. The service environment variables are private hosting configuration and must be verified in the existing provider dashboards without copying their values into chat or source control.
