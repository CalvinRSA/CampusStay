# Email verification, sessions and public metrics

Registration emails link to `/#/verify-email?token=…`. Opening the link renders a confirmation page. The **Verify and sign in** button posts the one-time credential in the request body. The API stores a digest and redeems it atomically against PostgreSQL. New credentials expire after 30 minutes. An unexpired Phase 1 link can also be redeemed by the new confirmation flow.

Redemption returns the same bearer session used for password sign-in and replaces the verification URL with the student's dashboard. A used, expired or invalid link gives the user a specific message and a way forward. The resend endpoint returns the same message for every email and limits replacement links to one per minute per unverified account. Resending replaces the previous credential.

The app checks an existing bearer session with `/auth/me` before rendering a protected route. Sign-in and logout synchronize across tabs on the same browser origin. A separate browser, device or origin has its own session. JWTs expire at the configured lifetime. Authenticated responses use `Cache-Control: no-store`. The landing page, password recovery and verification remain hash routes. Known direct path links are normalized to those routes after the host serves the static app shell.

## Public figures

| Label | Definition |
| --- | --- |
| Listings | Property records visible through the student listing API. This includes properties with no vacancies because students can still see them by removing the availability filter. |
| Verified Students | Student accounts whose email has been verified. Admin accounts are excluded. |

`GET /public/metrics` returns the two counts with a 60-second public cache lifetime. The landing page fetches on entry and offers a retry when figures are unavailable. A zero count is displayed as zero. The schema provides no satisfaction data, so the landing page leaves that claim out.

## Performance measurements

| Check | Phase 1 | Phase 2 |
| --- | ---: | ---: |
| Initial JavaScript, Vite production build | 392.09 kB | 298.14 kB |
| Initial JavaScript, gzip | 108.64 kB | 92.75 kB |
| SQL statements per listing request, 30 synthetic properties with one image each | 31 | 2 |
| Warm listings request, local median across 20 calls | 34.95 ms | 8.30 ms |
| Desktop sign-in to rendered dashboard, local Chromium median across three runs | 1,240 ms | 1,137 ms |

The new bundle loads dashboard, verification and reset code on demand. A single batched image query replaces per-listing image queries. Dashboard refreshes keep loaded content visible, and student dashboards reuse the profile already returned by the session flow. The local timing samples compare the two builds on the same machine and PostgreSQL fixture.

The deployed Phase 1 listings endpoint returned an empty array during the audit. Three consecutive read-only requests took 0.42–0.48 seconds end to end. The first health request took 0.42 seconds. These observations did not establish whether Render needed to start a suspended instance. Cold-start latency, Phase 2 production timings, and live Resend and R2 verification are pending the approved deployment.
