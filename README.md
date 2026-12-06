# CampusStay

CampusStay manages student accommodation intake. Students verify their email, browse accommodation and submit applications with supporting documents. Admins publish listings and review applications.

| Path | Contents |
| --- | --- |
| [frontend/](frontend/) | React 19 and TypeScript UI with Vite, React Router and Tailwind CSS |
| [backend/](backend/) | FastAPI, SQLAlchemy and PostgreSQL, Cloudflare R2 uploads, and Resend email |
| [docs/](docs/) | Architecture, setup, checks and deployment |

Use Python 3.12, Node.js 22.16 or compatible, npm and a local PostgreSQL database. Copy [backend/.env.example](backend/.env.example) to `backend/.env`, set the local database URL and generate a signing key. See [local setup](docs/development.md) for database and admin setup.

Run the API from `backend/` with a fresh virtual environment:

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --no-access-log
```

In another terminal, run the UI from `frontend/`:

```sh
npm ci
npm run dev
```

Open `http://localhost:5173`. The dev server proxies `/api` to the API on port 8000. FastAPI documentation is at `http://127.0.0.1:8000/docs`.

- [Email verification, public metrics and performance](docs/phase-2.md)
- [Architecture and data flow](docs/architecture.md)
- [Local setup, contribution and checks](docs/development.md)
- [Render deployment, smoke checks and rollback](docs/deployment.md)
