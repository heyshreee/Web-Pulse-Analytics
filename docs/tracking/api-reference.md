# WebPulse Analytics — HTTP & Socket.IO API Reference

This reference documents the live HTTP REST and Socket.IO contracts implemented in [`packages/server/src/`](../../packages/server/src/).

- [1. Base URLs & Health Endpoints](#1-base-urls--health-endpoints)
- [2. Authentication, CSRF & Error Format](#2-authentication-csrf--error-format)
- [3. Public Tracking & Live Count Endpoints](#3-public-tracking--live-count-endpoints)
- [4. Authenticated `/api/v1` Endpoints](#4-authenticated-apiv1-endpoints)
- [5. Real-Time Socket.IO Contract](#5-real-time-socketio-contract)
- [6. Security Notes](#6-security-notes)

---

## 1. Base URLs & Health Endpoints

- **Local Development:** `http://localhost:3000` (`DEFAULT_DEV_PORTS.API = 3000`)
- **Production:** `https://api.webpulseanalytics.tech`
- **Health Endpoints:**
  - `GET /` → `200 text/html`: `"WebPulse Analytics API is running..."`
  - `GET /health` → `200 application/json`: `{ "status": "ok", "service": "webpulse-server", "uptime": <seconds>, "timestamp": "<iso>" }`
  - `GET /api/v1/health` → `200 application/json`: Same JSON payload as `/health`

---

## 2. Authentication, CSRF & Error Format

- **Session Authentication (`middlewares/auth.js`):** Accepts an `HttpOnly` `token` cookie (`SameSite=Lax`, `Secure` in production, optional `COOKIE_DOMAIN`) or `Authorization: Bearer <jwt>`. JWTs must carry `purpose: 'session'` and pass `user_sessions` (`jti`) revocation checks.
- **CSRF (`middlewares/csrf.js`):** Non-`GET`/`HEAD`/`OPTIONS` `/api/v1/*` requests using cookies (without an `Authorization` header) must include `X-Requested-With` (e.g. `XMLHttpRequest`), returning `403 CSRF_PROTECTION` if missing. Public tracking paths (`/api/track*`, `/api/v1/track*`, `/api/v1/analytics/count*`) are exempt.
- **Rate Limits (`middlewares/rateLimiter.js`):** Authenticated routes enforce plan-scoped RPM via `apiPlanLimiter` (`X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After` on `429`). Auth routes enforce `authLimiter`, `credentialLimiter`, and `verificationLimiter`.
- **Standard Error Shape (`middlewares/errorHandler.js` & `utils/ApiResponse.js`):**
  ```json
  {
    "success": false,
    "error": "Validation failed",
    "code": "INVALID_PAYLOAD"
  }
  ```
  *(Note: Some middleware guards such as CORS `403`, CSRF `403`, and `auth.js` `401/503` return `{ "error": "...", "message": "..." }`.)*

---

## 3. Public Tracking & Live Count Endpoints

Both `/api/v1/track/*` and legacy `/api/track/*` (`packages/server/src/routes/v1/track.routes.js`) are public, non-credentialed for customer sites, and governed by `trackingCors.js`, `limiter` (`600/15m`), `consumeIngestionToken`, `isSafeApiKey` / `isValidTrackingId`, and `originService.validateIngestionOrigin`.

### `GET /api/v1/track/script.js` & `GET /api/v1/track/tracker.js` (also `/api/track/*`)

Returns the generic `@webpulse/tracker` JavaScript bundle (`Content-Type: application/javascript; charset=utf-8`, `Cache-Control: public, max-age=3600`). Rejects untrusted `Host` / `x-forwarded-host` headers with `400 INVALID_HOST`.

### `GET /api/v1/track/:trackingId/script.js` (also `/api/track/:trackingId/script.js`)

Returns the pre-configured tracker bundle for `:trackingId` (`trk_...`, UUID, `"auto"`, or `wpk_...`). Malformed/XSS payloads return `400 INVALID_TRACKING_ID`.

### `POST /api/v1/track/events` (also `POST /api/track/events`)

Primary SaaS ingestion endpoint accepting `application/json` and `text/plain` JSON (`sendBeacon`, `100kb` max).

- **Authentication:** `x-api-key` header, or body `tracking_id` / `trackingId` / `apiKey` (`trk_...`, UUID, `"auto"`, or secret `wpk_...`).
- **Request Body:**
  ```json
  {
    "event": "page_view",
    "type": "pageview",
    "url": "https://example.com/pricing",
    "referrer": "https://google.com",
    "title": "Pricing",
    "event_id": "optional-uuid-for-deduplication",
    "category": "custom",
    "properties": { "plan": "pro" }
  }
  ```
- **Responses:**
  - `200 OK`: `{ "success": true, "event": "page_view", "type": "pageview" }` (or `{ "success": true, "bot": true }` / `{ "success": true, "ignored": "DUPLICATE_EVENT_ID" }` / `"DUPLICATE_HIT"`).
  - `400`: `INVALID_JSON`, `INVALID_PAYLOAD`, `INVALID_API_KEY`, `ORIGIN_REQUIRED`.
  - `401`: Missing API key or tracking ID.
  - `403`: `ORIGIN_NOT_ALLOWED`, `ORIGIN_NOT_VERIFIED`, `ORIGIN_BLOCKED`, `ORIGIN_VERIFICATION_REQUIRED`, or disabled project.
  - `429`: `INGESTION_RATE_LIMITED` or monthly quota exceeded.

### `POST /api/v1/track/:trackingId` & `GET /api/v1/track/:trackingId` (also `/api/track/:trackingId`)

- **`POST`:** Legacy site-scoped ingestion accepting `{ "pageUrl": "...", "title": "...", "referrer": "..." }` and returning `{ "success": true, "count": <number> }`.
- **`GET`:** Returns `{ "count": <number> }` for the project.

### `GET /api/v1/analytics/count`

Returns `{ "count": <number> }` (overall count or filtered by optional `?url=<substring>`). Requires `x-api-key` (`wpk_*` secret key or `trk_*` public ID when `REQUIRE_API_KEY_FOR_ANALYTICS !== 'true'`). Uses `trackingCors`.

---

## 4. Authenticated `/api/v1` Endpoints

Mounted in [`packages/server/src/routes/v1/index.js`](../../packages/server/src/routes/v1/index.js):

| Router Base | Auth / Entitlements | Endpoints |
| :--- | :--- | :--- |
| `/api/v1/auth` | Rate-limited (`authLimiter` / `credentialLimiter` / `verificationLimiter`); `auth` on `/logout`, `/me`, `/surface-access` | `POST /register`, `/login`, `/logout`, `/verify-email`, `/resend-verification`, `/forgot-password`, `/reset-password`, `/google-login`; `GET /session`, `/me`, `/surface-access` |
| `/api/v1/projects` | `GET /share/:shareToken` is public; all others require `auth` + `apiPlanLimiter` + `requireSurfaceAccess()` | CRUD (`POST /`, `GET /`, `GET /:id`, `PUT /:id`, `DELETE /:id`); `GET\|PUT /:id/settings`, `PUT /:id/pin`, `PATCH /:id/archive`, `POST /:id/regenerate-token`, `POST\|DELETE /:id/share-token`, `GET /:id/verify`; Origins (`/origins*`); Team (`/members*`, `/invitations*`); Share Reports (`/share-reports*`); Project Analytics (`/:id/analytics/{overview,pages,sources,countries,devices,globe,export}`); API Keys (`/api-keys*`); Webhooks (`/webhooks*`, `requireFeature('webhooks')`) |
| `/api/v1/analytics` | `GET /count` public (`trackingCors`); all others require `auth` + `apiPlanLimiter` + `requireSurfaceAccess()` | `GET /overview`, `/organization`, `/globe` (`globe_analyze`), `/projects/:id/{overview,traffic,pages,activity,sources,countries,devices,globe,export}` |
| `/api/v1/plans` | Public | `GET /` (canonical 5-tier plan catalog) |
| `/api/v1/payment` | `GET /plans` public; others `auth` | `GET /plans`, `/history`, `/receipt/:id`; `POST /order`, `/verify`, `/downgrade`, `/receipt/:id/email` |
| `/api/v1/user` | `auth` + `apiPlanLimiter` + `requireSurfaceAccess()` | `PUT /profile`, `/avatar` (Multer 5 MB image), `/password`, `/notifications`; `GET /sessions`, `DELETE /sessions/:sessionId`; `GET /linked-accounts`, `POST /linked-accounts/telegram`, `DELETE /linked-accounts/:platform` |
| `/api/v1/usage` | `auth` + `requireSurfaceAccess()` | `GET /` (current monthly usage & quota summary) |
| `/api/v1/notifications` | `auth` + `requireSurfaceAccess()` | `GET /`, `PUT /:id/read`, `PUT /read-all`, `DELETE /:id` |
| `/api/v1/activity` | `auth` + `apiPlanLimiter` + `requireSurfaceAccess()` | `GET /`, `GET /:projectId` |
| `/api/v1/audit-logs` | `auth` + `apiPlanLimiter` + `requireSurfaceAccess()` (`Max`/`Enterprise`) | `GET /`; `PUT\|PATCH\|DELETE /:id` (`403 AUDIT_IMMUTABLE`) |
| `/api/v1/alpha` | `auth` + `apiPlanLimiter` (`Max`/`Enterprise`) | `GET /features`, `PATCH /flags/:flagKey`, `POST /experiments/:flagKey/run`, `POST /revoke` |
| `/api/v1/meta` | Public (`limiter` on `POST /contact`) | `GET /` (repo & contact metadata), `POST /contact` |

---

## 5. Real-Time Socket.IO Contract

Server setup in [`packages/server/src/server.js`](../../packages/server/src/server.js) and [`packages/server/src/socket/visitorSocket.js`](../../packages/server/src/socket/visitorSocket.js):

- **Origin Security:** Enforced on both Socket.IO CORS and raw WebSocket upgrades (`allowRequest`) via `isAllowedOrigin`.
- **Handshake Authentication:** Extracts JWT from `cookie.token`, `handshake.auth.token`, or `Authorization: Bearer`; validates `purpose === 'session'` and `isSessionActive(jti)`; revalidates every 5 minutes (`error` `'Session expired'`).
- **Client → Server Events:**
  - `join_project(projectId, callback)` — verifies project ownership (`user_id` / `owner_id`) or active `project_members` row (`{ success: true }` or `{ error: 'UNAUTHORIZED' }`).
  - `leave_project(projectId)` — leaves `project_${projectId}`.
- **Server → Client Events:**
  - `visitor_update`, `usage_update`, `new_notification`, `activity_new`.

---

## 6. Security Notes

- Frontend applications (`packages/{web-v1,web-v2,marketing}`) never send or receive `SUPABASE_SERVICE_KEY`.
- All project-scoped `/api/v1/projects/*` and `/api/v1/analytics/projects/*` handlers enforce `resolveAuthorizedProject(id, req.user.id, requiredRole)`.
- See [Security Audit & Posture](../security/security-audit.md) for the complete 16-area security review.
