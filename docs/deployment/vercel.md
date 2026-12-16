# Vercel monorepo migration

Local preparation only. Keep the automatic GitHub deployment workflow disabled and the four Vercel preview holds active. Do not dispatch the manual deployment workflows. The preview holds do not protect a push to the production branch. Keep Google OAuth pending.

## Cutover inventory

Recheck these audited settings immediately before an approved change. All four projects track `main` for production, including the separately branded Beta dashboard. The current production roots belong to the old release tree.

| Project | Current root | Candidate root | Domain |
| --- | --- | --- | --- |
| web-pulse-analytics-marketting | apps/marketing | packages/marketing | webpulseanalytics.tech and www |
| web-pulse-analytics | apps/v1 | packages/web-v1 | app.webpulseanalytics.tech |
| web-pulse-analytics-beta | apps/v2 | packages/web-v2 | beta.webpulseanalytics.tech |
| web-pulse-analytics-backend | backend | blocked, keep current root | api.webpulseanalytics.tech |

Record each current deployment ID, branch, root, overrides, domains and environment scopes before cutover. Keep a recoverable copy of settings in the approved secret store. Never paste credentials into a ticket. Coordinate the root changes with a release containing the new paths. Changing either side alone can break the next build.

## API release gate

The existing backend project still serves production. The workspace at `packages/server` requires a persistent Node listener. Leave the backend project untouched. Do not publish this listener as a Function. [Vercel WebSockets](https://vercel.com/docs/functions/websockets) still have a connection lifecycle bounded by the runtime. Reconnection and shared events address interruptions, but the repository requires persistent hosting. A Vercel-only release remains blocked pending an approved compatible runtime or a separately reviewed architecture change.

- Use Node 24, run `npm ci` at the repository root, then `npm --workspace=@webpulse/server start`. The server build checks code without starting a listener. Verify GeoIP data is available in the runtime.
- Use `NODE_ENV=production` with explicit `WP_ENVIRONMENT=preview` or `production`. Set `FRONTEND_URL` to the V1 origin for password resets and `BACKEND_URL` to the API origin. Replace the legacy frontend host before a future production start. Allow exact dashboard and marketing origins in `FRONTEND_URLS`. Never wildcard credentialed origins.
- Give preview a separate Supabase project, signing keys, Redis, sandbox email and test payments. Use host-only cookies. Keep all database and signing credentials on the server. Verify credentials independently because hostname checks cannot establish account ownership. Apply schema changes only under a separate database approval.
- One instance can use `WP_CLEANUP_MODE=inline`. Before scaling, configure `WP_SOCKET_REDIS_URL` with TLS pub/sub, `WP_REDIS_REST_URL` and `WP_REDIS_REST_TOKEN` for shared quotas. Set `WP_CLEANUP_MODE=external` on all processes and schedule exactly one non-overlapping hourly `npm --workspace=@webpulse/server run cleanup` with the same tier settings. This deletes expired data. Never run it to smoke-test production.
- Check health, preflight with X-WebPulse-App, authenticated WebSocket upgrades, room membership after reconnect, both tracking route versions, session revocation and test billing on an isolated stack before switching clients.

## Frontend build and delivery

Retain independent Vite projects and the audited frontend Node 26 setting. Allow access outside each root for the lockfile, shared packages, build scripts and tracker. Each [project configuration](https://vercel.com/docs/project-configuration/vercel-json) installs with `cd ../.. && npm ci`, builds with `npm run build` in its workspace and emits `dist`. Check for dashboard overrides. Preserve the SPA fallback and popup opener policy. Manual prebuilt workflows assemble their own routing and need a separate parity review before use.

1. Remove browser Supabase entries from future builds after approval. Only public values belong in `VITE_*`. Ensure VERCEL_ENV is exposed at build time or explicitly supply WP_ENVIRONMENT. For preview set HTTPS origins for VITE_API_URL, VITE_V1_APP_URL, VITE_V2_APP_URL, VITE_MARKETING_URL and VITE_CDN_URL. Use an isolated VITE_SOCKET_URL if separate. Only use test payment keys. Use the package templates for local development.
2. Validate Marketing first. It compiles the dependency-free SDK into `dist/tracker.js` with the configured API base. Check that both direct and query-string requests return JavaScript, cross-origin resource policy and public CORS without credentials. Check an unrelated deep link still returns the SPA. Embed the script on a separate origin and confirm a page view and custom event reach the intended collector.
3. The new production build defaults new dashboard snippets to `https://www.webpulseanalytics.tech/tracker.js`. This requires the new Marketing artifact first. Existing snippets using the CDN hostname still need DNS. Only after approval, attach `cdn.webpulseanalytics.tech` to Marketing, use the DNS target supplied for that project, verify TLS and repeat the SDK checks. Then set VITE_CDN_URL to that HTTPS origin in both dashboards and rebuild. Keep the www path available.
4. Validate V1 and Beta independently, including authenticated routes, access gates, real-time updates and snippet generation. Keep the holds until explicit release approval. If validation fails, stop promotion, restore saved project settings and previous deployment aliases, and recheck the API, dashboards and SDK. See [rollback procedure](../architecture/rollback.md).
