# Render deployment and rollback

This cleanup was prepared locally from `main` at `228a0a8`. The repository has no tracked Render Blueprint, Dockerfile or CI configuration. The URLs below come from the source. The live settings, service types, linked branches, auto-deploy settings, provider connections and last successful deployment SHA still require dashboard confirmation.

| Render setting | Frontend, if configured as a Static Site | Backend Web Service |
| --- | --- | --- |
| URL in code | `https://campusstay.co.za` | `https://campusstay-backend.onrender.com` |
| Branch | Confirm existing linked branch | Confirm existing linked branch |
| Root directory | `frontend` | `backend` |
| Build command | `npm ci && npm run build` | `pip install -r requirements.txt` |
| Publish directory | `dist` relative to service root | N/A |
| Start command | N/A | `python -m uvicorn app.main:app --host 0.0.0.0 --port "$PORT" --no-access-log` if a command is needed. Confirm and retain the existing compatible production launcher. |
| Health check | Check the site and its hash routes | `/health` supports GET and HEAD |
| Auto-deploy | Confirm before release | Confirm before release |

The build values in the table are compatible with this checkout. Preserve the current service roots and launchers if equivalent. The Uvicorn example keeps server error and application logs enabled and disables the default access log, which includes query strings on verification requests.

1. In each service's **Settings** and **Events**, record the current branch, root, build and start or publish settings, health path, auto-deploy mode and last successful deploy SHA. Confirm that deploy is available for rollback. Record environment variable names only.
2. Review the cleanup branch and bring it into the confirmed deployment branch after local acceptance. If settings need coordinated edits, pause auto-deploy before the merge and deploy the intended commit manually. Keep the existing database, R2 bucket, Resend connection and URLs.
3. Check both service events, startup logs and the smoke checks below before restoring the original auto-deploy setting. If a release fails, pause auto-deploy, restore the recorded service settings, then use the service's rollback action for the previous successful deploy. If unavailable, redeploy the recorded commit with its original settings. Recheck both URLs and restore the intended auto-deploy mode after recovery.
4. After production passes, verify the GitHub App installation includes this repository and confirm Render is connected through that authenticated integration. Review public forks and GitHub Pages dependencies before seeking explicit visibility-change approval. Once approved, use the repository's **Settings → General → Danger Zone → Change repository visibility** and select **Private**. Verify the visibility and trigger a fresh deploy for **both** services from the private repository. Verify the deploy events, both URLs and auto-deploy settings again.

## Smoke checks

- Load the frontend and refresh a hash route. Check the API's `GET /health` and `HEAD /health`, and confirm a successful database-backed request.
- Sign in as a test student and test admin, confirm their dashboard redirects, and verify each gets the intended access restrictions.
- Open the property listing and a property detail. Use a test property for write checks.
- Submit and reopen a sample application, upload synthetic PDFs and verify document access from the authorized review flow. Check application outcomes with a test account.
- Verify registration, reset and application emails in a controlled inbox. Review startup and provider errors without copying tokens or student data.
