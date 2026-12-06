# Architecture

| Component | Runtime role |
| --- | --- |
| React client | Hash routes handle sign-in, verification, password reset, and student and admin dashboards. |
| FastAPI | `app.main:app` mounts auth, property, application and admin routes. Protected endpoints use bearer JWTs. Email verification exchanges a single-use link credential for the same kind of session as a password sign-in. |
| PostgreSQL | SQLAlchemy models store accounts, properties, applications, review status, tokens and upload URLs. |
| Cloudflare R2 | The backend uses the S3-compatible API to store images and supporting PDFs. The client reads the URLs returned by the API. |
| Resend | The API sends verification, password-reset, and application emails. Account links point to hash routes on the configured frontend. |

The frontend sends API requests through the Vite proxy during local development and directly to the configured API URL in the static build. The backend queries PostgreSQL and calls R2 or Resend when a request needs those services. The runtime still mounts `/uploads` for legacy property images under `backend/static/uploads/properties`.

Both the `/applications` and `/students/applications` route families are registered for existing callers. Consult the running API's OpenAPI document for available methods. SQLAlchemy creates missing tables at startup. The current repository has no application Alembic configuration or migration revisions. See [schema setup](development.md#database-schema).

See [Phase 2 behaviour and measurements](phase-2.md) for verification, browser sessions, and the public aggregate endpoint.
