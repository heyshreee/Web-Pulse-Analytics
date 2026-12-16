# Troubleshooting

Common issues and resolutions when developing, testing, or deploying WebPulse Analytics across the npm workspaces monorepo.

- [Local Development](#local-development)
- [Workspaces & Dependencies](#workspaces--dependencies)
- [Tracking & Ingestion](#tracking--ingestion)
- [Authentication & Sessions](#authentication--sessions)
- [Socket.IO & Real-Time](#socketio--real-time)
- [Supabase & Database](#supabase--database)
- [Frontend Build, Lint & Typecheck](#frontend-build-lint--typecheck)
- [Production Deployment](#production-deployment)
- [Getting More Help](#getting-more-help)

---

## Local Development

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `Missing required environment variable: JWT_SECRET` | Missing server env configuration | Copy `.env.example` to `.env` (or `packages/server/.env.example` to `packages/server/.env`), fill `JWT_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_KEY`, and verify with `node scripts/check-env.js --mode=env --target=server` |
| Frontend cannot reach backend API | Wrong `VITE_API_URL` or proxy mismatch | Set `VITE_API_URL=http://localhost:3000/api` (and `BACKEND_URL=http://localhost:3000` for Vite dev proxies) in `packages/<app>/.env` and restart Vite |
| Port already in use (`3000`/`5173`/`5174`/`5175`) | Conflicting local process | Stop the conflicting process or override `PORT` (server) / `--port` (Vite). Canonical dev ports are `5173` (V1), `5174` (Marketing), `5175` (V2), and `3000` (Server) |
| Browser CORS errors (`403 CORS_ORIGIN_DENIED`) | `FRONTEND_URLS` missing app origin | Ensure `FRONTEND_URLS=http://localhost:5173,http://localhost:5174,http://localhost:5175` in `packages/server/.env` and restart `@webpulse/server` |
| Marketing `/login` or `/beta` redirects to wrong host | Missing `VITE_APP_URL` / `VITE_V2_APP_URL` | Set `VITE_APP_URL=http://localhost:5173`, `VITE_V1_APP_URL=http://localhost:5173`, `VITE_V2_APP_URL=http://localhost:5175` in `packages/marketing/.env` and restart Vite |

---

## Workspaces & Dependencies

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `@webpulse/tracker` import fails in `@webpulse/server` or missing `dist/` | Tracker bundle not built yet | Run `npm --workspace=@webpulse/tracker run build` from the repository root |
| `Cannot find module '@webpulse/constants'` or `@webpulse/utilities` | Dependencies installed inside a subfolder instead of root | Delete subfolder `node_modules` if created, ensure no per-package `package-lock.json` exists, and run `npm install` at the repository root; verify with `node scripts/verify-workspace.js` |
| Windows V8 memory allocation error during `npm test` | Parallel test runners exhausting virtual memory | Run tests sequentially: `npm --workspace=@webpulse/server test` (already uses `--test-concurrency=1`), and run frontend builds/tests one workspace at a time |

---

## Tracking & Ingestion

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `400 INVALID_TRACKING_ID` on `/script.js` or `/track/events` | Malformed tracking ID (XSS payload, spaces, unsupported format) | Pass a valid `trk_...`, UUID, `"auto"` (on `/events`), or `wpk_...` key. See [SDK Guide](../tracking/sdk-guide.md) |
| `400 INVALID_HOST` on `/api/v1/track/script.js` | Untrusted `Host` or `x-forwarded-host` header | Request via a canonical domain (`api.webpulseanalytics.tech`), `BACKEND_URL`, `FRONTEND_URLS`, or `localhost` in non-production |
| `403 ORIGIN_NOT_ALLOWED` / `ORIGIN_NOT_VERIFIED` / `ORIGIN_BLOCKED` | Request origin is not verified in `project_origins` | Register and verify the exact `<scheme>://<hostname>[:port]` via DNS TXT or `.well-known` file; subdomains are not auto-authorized |
| `403 ORIGIN_VERIFICATION_REQUIRED` | `STRICT_ORIGIN_VERIFICATION=true` with 0 verified origins | Register and verify at least one origin for the project or set `STRICT_ORIGIN_VERIFICATION=false` during legacy grace period |
| `429` Rate Limit / Quota Exceeded | Ingestion EPS/burst (`consumeIngestionToken`), IP limiter (`600/15m`), or monthly plan quota reached | Check `Retry-After` header and account usage (`GET /api/v1/usage`). Duplicate retries with the same `event_id` are deduplicated |

---

## Authentication & Sessions

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `403 CSRF_PROTECTION` on mutating requests | Missing `X-Requested-With` header on cookie auth | Send `'X-Requested-With': 'XMLHttpRequest'` on non-GET `/api/v1/*` requests (already included in `utils/api.js`) |
| `401 Session has been revoked` or unexpected logout | Session revoked in `public.user_sessions` or `JWT_SECRET` rotated | Sign in again; keep `JWT_SECRET` consistent across restarts and verify `credentials: 'include'` |
| `403 SURFACE_ACCESS_DENIED` on V2 Beta | Account plan is `nano` or `lite` (`v2_beta: false`) | V2 Beta requires `pro`, `max`, or `enterprise`. Use Stable V1 (`:5173` / `app.webpulseanalytics.tech`) or upgrade |
| Google OAuth popup fails (`COOP` error) | Missing `Cross-Origin-Opener-Policy` header | Ensure `Cross-Origin-Opener-Policy: same-origin-allow-popups` is preserved in `vite.config.js` and `packages/*/vercel.json` |

---

## Socket.IO & Real-Time

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| Dashboard socket disconnected locally | `VITE_SOCKET_URL` mismatch or Vite WS proxy error | Verify `@webpulse/server` is running on `:3000`, `VITE_SOCKET_URL=http://localhost:3000`, and `BACKEND_URL=http://localhost:3000` |
| `400` / rejected WebSocket upgrade | Origin not in `allowedOrigins` | Add the dashboard origin to `FRONTEND_URLS` (`packages/server/src/config/origins.js`) — `allowRequest` validates raw WS upgrades |
| `UNAUTHORIZED` on `join_project` | User is neither project owner nor active `project_members` row | Confirm membership row exists with `status = 'active'` in `public.project_members` |

---

## Supabase & Database

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| Missing tables on local Postgres | Ran `supabase/migrations/` without base tables | On a fresh local DB, apply `supabase/development_full_schema.sql` first, then `supabase/seed.sql` (see [Database Migrations](../database/migrations.md)) |
| `user_sessions` revocation warning in logs | Migration `20261020000001_user_sessions.sql` not yet applied | Follow the reviewed reconciliation steps in [Database Migrations](../database/migrations.md#4-production-schema_migrations-reconciliation-brjltpxgthgjiaufycvc) |
| `npm run check:migrations` fails | Duplicate timestamps, empty SQL, or unguarded destructive DDL | Keep timestamps unique and additive; never use `DROP TABLE`, `TRUNCATE`, or unguarded `DROP COLUMN` |

---

## Frontend Build, Lint & Typecheck

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `npm run build` fails inside `packages/web-v1` (or `web-v2`/`marketing`) | `shared/*` workspaces not linked at root | Run `npm install` at repository root; in Vercel set Install Command `cd ../.. && npm ci` with "Include source files outside of the Root Directory" enabled (see [Vercel Guide](../deployment/vercel.md)) |
| `VITE_*` changes not reflected | Built bundle caches old compile-time values | Rebuild with `npm --workspace=<pkg> run build` after updating `.env` |

---

## Production Deployment

- **Mixed content or cookie rejection:** Serve all domains over HTTPS (`webpulseanalytics.tech`, `app.webpulseanalytics.tech`, `beta.webpulseanalytics.tech`, `api.webpulseanalytics.tech`) and set `COOKIE_DOMAIN=.webpulseanalytics.tech`.
- **Deep links return 404 on SPA refresh:** Verify `packages/<app>/vercel.json` (or `.vercel/output/config.json` in CI prebuilt deployments) includes the `/(.*) -> /index.html` fallback.
- **Database migrations missing:** Remember CI/CD and `release.yml` never apply Supabase SQL automatically.

---

## Getting More Help

- [Getting Started](getting-started.md) · [Architecture Overview](../architecture/overview.md) · [API Reference](../tracking/api-reference.md) · [SDK Guide](../tracking/sdk-guide.md)
- [Database Schema](../database/schema.md) · [Deployment Guide](../deployment/deployment.md) · [Vercel Guide](../deployment/vercel.md) · [Security Audit](../security/security-audit.md)
- Contributing & support: [CONTRIBUTING.md](../../CONTRIBUTING.md) · [SUPPORT.md](../../SUPPORT.md) · [SECURITY.md](../../SECURITY.md)
