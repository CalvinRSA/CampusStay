# Local setup and contribution

Install Python 3.12, Node.js 22.16 or compatible, npm and PostgreSQL. Create an empty development database and a user that owns it. For example, run the following against your **local** PostgreSQL instance as a database administrator. The password shown is sample data.

```sql
CREATE ROLE campusstay LOGIN PASSWORD 'local-password';
CREATE DATABASE campusstay_dev OWNER campusstay TEMPLATE template0 ENCODING 'UTF8';
```

From `backend/`, copy `.env.example` to `.env` and set the URL to your disposable database. Generate a local signing key with `python3.12 -c 'import secrets; print(secrets.token_urlsafe(48))'` and paste it into your untracked `.env`. Follow the [README](../README.md) to run both services. After startup creates the tables, use the operator script from `backend/` to create a test admin. It prompts for the password without echoing it.

```sh
python create_admin.py --email admin@example.com --name 'Sample Admin'
```

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string. A plain `postgresql://` URL uses psycopg 3. |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB` | Legacy local fallback when `DATABASE_URL` is absent. |
| `SECRET_KEY` | Required JWT signing key. |
| `ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES` | JWT algorithm and sign-in token lifetime. Defaults are HS256 and 60 minutes. |
| `FRONTEND_URL` | Base URL for links in email. Defaults to the production site. Set the local URL when testing email. |
| `BACKEND_URL` | Informational URL shown by the health response. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` | Required at startup. The account identifies the storage endpoint, the keys authorize object operations, and the bucket and public URL determine storage and browser access. Use placeholders for offline startup and an isolated test bucket for provider checks. |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `FROM_NAME` | Optional email credentials and sender identity. Without the API key, the application skips sending. Use a verified test sender and an inbox you control for end-to-end checks. |
| `VITE_API_PROXY_TARGET` | Vite development proxy destination. Defaults to `http://127.0.0.1:8000`. |
| `VITE_API_BASE_URL` | Optional public client API base. Defaults to `/api` in dev and the existing Render API URL in builds. Vite variables are public. |

Use sample people, properties and documents for testing. Review the existing CORS allowlist in `backend/app/main.py` if you configure a separately hosted browser origin.

## Database schema

Starting the API calls SQLAlchemy's `create_all` against the configured database. This supports setup of an empty database and leaves existing tables as they are. The tracked code has no Alembic project or revisions even though Alembic is listed as a dependency. There is no migration command for this checkout. `backend/init_db.sql` is a historical, destructive schema snapshot for disposable databases only. Use the application startup path for normal setup.

## Checks

From `frontend/`, run `npm ci`, `npm run typecheck`, `npm run build` and `npm run lint`. Commit `package-lock.json` along with intentional dependency changes. Install the browser once with `npx playwright install --only-shell chromium`, then run `npm run test:e2e` for the desktop and mobile viewport checks. On Linux use `--with-deps` if system libraries are missing. The browser suite starts a local Vite server and mocks API responses.

The GitHub Actions workflow runs on pull requests and on pushes to `main`. The **Frontend** job installs from the lockfile, runs lint and TypeScript checks, builds, checks the static output, and runs the browser suite. The **Backend** job provisions PostgreSQL 17 and runs the API smoke test with test credentials and mocked provider calls. Render remains responsible for deployment after merge.

The lint command uses [ESLint bulk suppressions](https://eslint.org/docs/latest/use/suppressions) for existing errors by file and rule. Any unsuppressed lint warning or error fails CI. If a change resolves a suppressed issue, run `npm run lint -- --prune-suppressions` and commit the reduced baseline.

From `backend/`, create an empty local PostgreSQL database named `campusstay_test`. Use the same setup as above with this database name. Then run the following in your virtual environment:

```sh
python -m pip install -r requirements-test.txt
export DATABASE_URL=postgresql://campusstay:local-password@127.0.0.1:5432/campusstay_test
export SECRET_KEY=local-test-key RESEND_API_KEY=mock-only FRONTEND_URL=http://localhost:5173
export R2_ACCOUNT_ID=example R2_ACCESS_KEY_ID=placeholder R2_SECRET_ACCESS_KEY=placeholder
export R2_BUCKET=campusstay-test R2_PUBLIC_URL=https://uploads.example.invalid
python -m compileall -q app create_admin.py tests
python -m unittest discover -s tests -v
```

Use a fresh database for each run. The test creates sample accounts, a property and an application. Use the flows in the [deployment checklist](deployment.md#smoke-checks) for live provider verification.

If the API fails before startup, check the database connection, signing key and all five R2 variables. If the dev browser receives a proxy error, start Uvicorn and verify the port matches `VITE_API_PROXY_TARGET`. To test the production build with the local API, build with `VITE_API_BASE_URL=/api npm run build` and run `npm run preview` with the API running.

## Phase 1 baseline

At baseline `228a0a8`, the frontend production build and TypeScript compilation passed. ESLint reported 37 errors and two warnings. At the end of Phase 1, the build and type check passed. ESLint had 36 errors and two warnings before the baseline suppressions were applied.

The original backend dependency install required a C compiler to build `psycopg2`. The binary distribution installs on the verified Python 3.12 setup and retains the `psycopg2` driver name. The baseline and cleanup API both started against separate disposable PostgreSQL 17 databases and created the same five tables. The cleanup smoke check exercised sign-in, role restrictions, listings, application submission and review, document upload, email verification and password reset. R2 and Resend were mocked.
