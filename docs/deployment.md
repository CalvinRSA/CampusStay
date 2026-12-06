# Render deployment and rollback

Phase 2 was based on the Phase 1 merge at `39997f5`. The repository has no tracked Render Blueprint or Dockerfile. The URLs below come from the source. The live settings, service types, linked branches, auto-deploy settings, provider connections and last successful deployment SHA still require dashboard confirmation.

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

The build values in the table are compatible with this checkout. Preserve the current service roots and launchers if equivalent. The Uvicorn example keeps server error and application logs enabled and disables the default access log, which can include query strings from legacy clients.

1. In each service's **Settings** and **Events**, record the current branch, root, build and start or publish settings, health path, auto-deploy mode and last successful deploy SHA. Confirm that deploy is available for rollback. Record environment variable names only.
2. Review the Phase 2 pull request and wait for deployment approval before merging or deploying. If settings need coordinated edits, pause auto-deploy before the merge and deploy the intended commit manually. Keep the existing database, R2 bucket, Resend connection and URLs.
3. Check both service events, startup logs and the smoke checks below before restoring the original auto-deploy setting. If a release fails, pause auto-deploy, restore the recorded service settings, then use the service's rollback action for the previous successful deploy. If unavailable, redeploy the recorded commit with its original settings. Recheck both URLs and restore the intended auto-deploy mode after recovery.

## Final phase repository visibility

CampusStay stays public during Phase 2. During the final phase, verify the GitHub App installation includes this repository and confirm Render is connected through that authenticated integration. Review public forks and GitHub Pages dependencies before seeking explicit visibility-change approval. Once approved, use the repository's **Settings → General → Danger Zone → Change repository visibility** and select **Private**. Verify the visibility and trigger a fresh deploy for **both** services from the private repository. Verify the deploy events, both URLs and auto-deploy settings again.

## Phase 2 cutover

This release uses the existing databases, providers, credentials and service URLs. It requires no schema migration or new environment variables. Confirm that the backend's `FRONTEND_URL` matches the canonical site origin in the verification emails.

Deploy the backend before the frontend during the approved cutover. The new frontend expects `POST /auth/verify-email`, `POST /auth/resend-verification` and `GET /public/metrics`. A tab running the previous frontend may still try the old GET verification endpoint. Refresh it to get the confirmation screen. Keep both service versions coordinated if rolling back. A link issued by Phase 2 needs the Phase 2 API for redemption.

The public frontend returned the app shell for `/student/dashboard`, `/admin/dashboard`, `/verify-email` and `/reset-password` during the Phase 2 audit. Preserve the catch-all rewrite. In Render's **Redirects/Rewrites**, use source `/*`, destination `/index.html`, action **Rewrite** if the rule needs to be recreated. [Render rewrite documentation](https://render.com/docs/redirects-rewrites)

## Smoke checks

- Load the frontend and refresh a hash route. Check the API's `GET /health` and `HEAD /health`, and confirm a successful database-backed request.
- Sign in as a test student and test admin, confirm their dashboard redirects, and verify each gets the intended access restrictions.
- Open the property listing and a property detail. Use a test property for write checks.
- Submit and reopen a sample application, upload synthetic PDFs and verify document access from the authorized review flow. Check application outcomes with a test account.
- In a controlled inbox, open a registration link after closing the signup tab. Confirm explicitly, check the signed-in dashboard and refresh it. Reopen the link and confirm it explains that it has been used. Also check an expired link and a resend. Verify password reset and application emails. Review startup and provider errors without copying tokens or student data.
- Check that the landing page matches `GET /public/metrics`. Zero is a valid count. Provider and database failures should surface as errors instead of invented figures.
