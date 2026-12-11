# WebPulse Analytics — Security Audit & Hardening Posture

**Audit Baseline:** `development` (`e475ff4` + final verification remediation, following Phase 2 monorepo migration & security hardening commits `457fd20`..`0e2363d`)  
**Scope:** Full 16-area security assessment distinguishing **FIXED** controls (with verified file/line/commit evidence) from **REMAINING / OPERATIONAL** risks.

> **Disclosure Policy:** Report vulnerabilities privately per [SECURITY.md](../../SECURITY.md). Never disclose real credentials, PII, or unpatched exploits publicly.

---

## Executive Summary Table

| # | Audit Area | Status | Key Verification / Remaining Note |
| :---: | :--- | :---: | :--- |
| 1 | Secret exposure | **FIXED / VERIFIED** | `.env*` gitignored; 9 local `.env*` files untracked; `.gitleaks.toml` + `security.yml`; `check-env.js` prints 0 values |
| 2 | Public `VITE_*` variables | **FIXED / VERIFIED** | Removed unused `VITE_SUPABASE_*` from frontend templates; `check-env.js` blocks `VITE_*SECRET*` keys; explicit `import.meta.env.*` extraction prevents whole-object bundle inlining |
| 3 | Auth boundaries & sessions | **HARDENED + RISK** | JWT `purpose` + `jti` revocation + dummy bcrypt compare; **risk:** `user_sessions` fails open until live DB migration `20261020000001` is applied; 6-digit OTP uses `Math.random()` |
| 4 | Supabase RLS | **HARDENED + RISK** | All 30 tables enable RLS + InitPlan; `audit_logs` deduped (`20261210000001`); **risk:** migrations `20261020*`–`20261210*` unapplied on `brjltpxgthgjiaufycvc`; `service_role` bypasses RLS |
| 5 | SQL / PostgREST injection | **FIXED + NOTE** | `isSafeApiKey` / `isValidTrackingId` guard `.or()` & `.eq()` in tracking + CORS; **note:** `getEventCount` `?url=` `.ilike()` does not escape `%`/`_` wildcards |
| 6 | API input validation | **HARDENED + NOTE** | `100kb` JSON/text limits, type checks, `timingSafeEqual` Razorpay HMAC, delivery-time DNS SSRF guard; **note:** inconsistent `{ error }` vs `{ success: false }` on some middleware; `updateProfile` `.select().single()` returns full row |
| 7 | CORS isolation | **FIXED / VERIFIED** | `apiCors` strict allowlist (`403 CORS_ORIGIN_DENIED`), zero wildcards; `trackingCors` isolated & non-credentialed |
| 8 | Origin verification & grace mode | **HARDENED + CONFIG RISK** | Exact `<scheme>://<host>[:port]` check on `project_origins`; **risk:** `STRICT_ORIGIN_VERIFICATION` defaults to `false` (grace mode when 0 origins registered) |
| 9 | Tracking ID & script XSS validation | **FIXED / VERIFIED** | `@webpulse/tracker` `isValidTrackingId`, `safeJsonLiteral`, and `resolveTrackerApiBaseUrl` allowlist block script breakout & host injection |
| 10 | Rate limiting & IP trust | **HARDENED + OP RISK** | Fixed `getClientIp` (`req.ip`), 6 rate limiters active; **risk:** all limiters use process-local memory / `Map` stores (not shared across instances) |
| 11 | Ingestion abuse & privacy egress | **HARDENED + PRIVACY NOTE** | `isBot`, hit-hash cache, atomic quota RPC, `event_id` dedupe, `/24` IPv4 `/48` IPv6 truncation; **note:** `getHighAccuracyGeo` sends raw IP to `ipwho.is` (`api.ipify.org` on localhost) |
| 12 | `sendBeacon` (`text/plain`) parsing | **FIXED / VERIFIED** | Scoped strictly to `/api/track` & `/api/v1/track` (`100kb` limit), returning `400 INVALID_JSON` on parse failure |
| 13 | Socket.IO auth & `project_members` | **FIXED / VERIFIED** | Raw WS `allowRequest` origin check, 5m session revalidation, and active `project_members` check added in `visitorSocket.js` |
| 14 | Authorization & entitlements | **FIXED / VERIFIED** | `resolveAuthorizedProject` RBAC across project/analytics/share/key/webhook routes; `requireFeature` & `requireSurfaceAccess` |
| 15 | Dependency vulnerabilities | **FIXED / VERIFIED** | Pruned 22 unused frontend deps; replaced `node-fetch`; root `overrides` pins `ws` `^8.23.2` (matching `engine.io`); `npm audit --omit=dev --audit-level=high` exits `0` (`0 vulnerabilities`) |
| 16 | Sensitive logging & Docker non-root | **HARDENED + NOTE** | `sanitizeAuditMetadata` redacts secrets; `Dockerfile` runs multi-stage `node:22-alpine` as `USER node`; **note:** `payment.controller.js:33` logs `{ userId, planId, amount }` |

---

## Detailed 16-Area Audit Findings

### 1. Secret Exposure & Scanning
- **FIXED / VERIFIED:**
  - `.gitignore` excludes all `.env`, `.env.*` (except `*.env.example`). Verified `9` local `.env*` files inside `packages/{web-v1,web-v2,marketing,server}/` remain untracked (`d2723c4`, `0e2363d`).
  - Root [`.env.example`](../../.env.example) documents all 35 variables with explicit `[Server-Only Secret]`, `[Server-Only Config]`, and `[Browser-Visible Public]` classifications (`21075d5`).
  - [`scripts/check-env.js`](../../scripts/check-env.js) validates templates and active `.env` files without ever printing values, and scans for live secret prefixes (`sk_live_`, `rzp_live_`, `re_`, `ghp_`, `AIza`, `eyJ...`).
  - [`.gitleaks.toml`](../../.gitleaks.toml) extends default Gitleaks rules, allowlisting only explicit doc/test placeholders, enforced by [`.github/workflows/security.yml`](../../.github/workflows/security.yml).
- **REMAINING RISK:** Local gitignored scratch folders (e.g. `.agents/`, `report/`) and full git history should continue to be covered by GitHub secret scanning and push protection.

### 2. Public `VITE_*` Frontend Variables
- **FIXED / VERIFIED:**
  - Removed unused `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from `packages/{web-v1,web-v2,marketing}/.env.example` (`e979fbc`).
  - [`scripts/check-env.js`](../../scripts/check-env.js#L114) enforces `FORBIDDEN_FRONTEND_SECRET_KEY_RE` (`/^VITE_.*(SECRET|SERVICE_KEY|PRIVATE_KEY|PASSWORD|TOKEN)/i`) so private keys cannot accidentally enter Vite client bundles.
  - Frontend URL helpers ([`packages/web-v1/src/utils/auth.js`](../../packages/web-v1/src/utils/auth.js), [`packages/web-v2/src/utils/auth.js`](../../packages/web-v2/src/utils/auth.js), [`packages/marketing/src/utils/urls.js`](../../packages/marketing/src/utils/urls.js)) explicitly read only the required `import.meta.env.*` keys (`PROD`, `VITE_V1_APP_URL`, `VITE_V2_APP_URL`, `VITE_APP_URL`, `VITE_MARKETING_URL`, `VITE_API_URL`, `VITE_CDN_URL`) instead of passing bare `import.meta.env` as an object, preventing Vite from inlining unrelated local `.env*` keys (such as stale `VITE_SUPABASE_ANON_KEY`) into `dist/` assets.
  - `@webpulse/tracker` (`packages/tracker/dist/tracker*.js`) contains zero backend secrets, React, or Supabase dependencies (verified by `scripts/verify-workspace.js`).

### 3. Authentication Boundaries & Session Lifecycle
- **FIXED / VERIFIED:**
  - [`packages/server/src/utils/jwt.js`](../../packages/server/src/utils/jwt.js) enforces `TOKEN_PURPOSE` (`session` vs `password_reset` `15m` TTL) and `jti` claims; `auth.js` rejects `password_reset` tokens on authenticated routes.
  - [`packages/server/src/controllers/auth.controller.js`](../../packages/server/src/controllers/auth.controller.js):
    - Uses dummy bcrypt hash comparison (`L145-146`) to prevent account-existence timing side channels.
    - Returns generic messages on `forgotPassword` (`L350-355`) and `resendVerification` (`L321-323`).
    - `resetPassword` (`L409-439`) verifies `purpose`, validates active `user_sessions` row, burns the reset token, and calls `revokeAllSessions(userId)`.
    - Sets `HttpOnly` cookies (`L39-60`, `secure: NODE_ENV === 'production'`, `sameSite: 'lax'`, optional `COOKIE_DOMAIN`) and clears stale host-only cookies on `COOKIE_DOMAIN` login/logout.
    - `googleLogin` (`L501-560`) verifies Google JWT signatures (`verifyIdToken` with `audience: env.googleClientId`) or `tokeninfo` `aud`/`azp` match + verified email check.
- **REMAINING / OPERATIONAL RISKS:**
  - **Fail-open session revocation on unmigrated DB:** [`packages/server/src/services/session.service.js`](../../packages/server/src/services/session.service.js#L49-L63) returns `null` (falling back to stateless JWT validity) when `public.user_sessions` does not exist. Because migration `20261020000001_user_sessions.sql` is **not yet applied** to live Supabase `brjltpxgthgjiaufycvc`, server-side logout/password-reset revocation will not enforce until that migration is applied.
  - **Weak OTP PRNG:** Email verification OTPs (`auth.controller.js:109,326`) use `Math.floor(100000 + Math.random() * 900000)` rather than `crypto.randomInt(100000, 1000000)` (mitigated by `verificationLimiter` 8 attempts/15m and 10m TTL).
  - **Dual token delivery:** `login` / `verifyEmail` / `googleLogin` set the `HttpOnly` cookie and also return `token` in the JSON body for non-browser API consumers; XSS on a dashboard origin must remain prevented because JS callers ignore the returned token and send `credentials: 'include'`.

### 4. Supabase Row Level Security (RLS)
- **FIXED / VERIFIED:**
  - All `30` tables in `public.*` have `ENABLE ROW LEVEL SECURITY` with InitPlan `(SELECT auth.uid())` optimization (`docs/database/rls-policies.md`).
  - `20261210000001_reconcile_schema_and_pinning.sql` (`5885e18`) removes the duplicate `audit_logs` SELECT policy (`REVOKE UPDATE, DELETE` already in `20261130000001`).
  - Static check [`scripts/check-migrations.mjs`](../../scripts/check-migrations.mjs) rejects `DROP DATABASE`, `DROP SCHEMA ... CASCADE`, `DROP TABLE`, `TRUNCATE`, and unguarded `DROP COLUMN`.
- **REMAINING / OPERATIONAL RISKS:**
  - **Unapplied live migrations:** Production Supabase `brjltpxgthgjiaufycvc` currently records 7 historical migrations (`20261001063232`–`20261011182612`); repo migrations `20261020000001` through `20261210000001` (including `user_sessions`, `project_origins`, `ingested_events`, `shared_reports`, `project_invitations`, `webhooks`, and `projects.is_pinned` backfill) are **unapplied** live.
  - **`service_role` bypass:** `@webpulse/server` uses `SUPABASE_SERVICE_KEY`, which intentionally bypasses RLS; all tenant isolation depends on controller/middleware authorization.
  - **Future direct-client hardening:** As documented in [`docs/database/rls-policies.md`](../database/rls-policies.md#4-hardening-considerations-before-any-future-direct-client-queries), `public.users` stores `password_hash`, `otp_code`, `reset_token`, and `telegram_bot_token` on rows readable via `auth.uid() = id`; restrict column privileges before ever enabling direct frontend Supabase queries.

### 5. SQL & PostgREST Filter Injection
- **FIXED (`452d5a0`):**
  - [`packages/server/src/controllers/visitor.controller.js`](../../packages/server/src/controllers/visitor.controller.js#L1107-L1615) and [`trackingCors.js`](../../packages/server/src/middlewares/trackingCors.js#L56-L62) validate `trackingId` / `apiKey` via `isSafeApiKey` (`^[A-Za-z0-9_-]{4,128}$`) and `isValidTrackingId` **before** building `.or(\`tracking_id.eq.${apiKey},id.eq.${apiKey}\`)` or `.eq()` queries, blocking PostgREST `,`/`.`/`(` syntax injection.
- **REMAINING NOTES:**
  - `visitor.controller.js:1670` (`getEventCount`) passes query string `req.query.url` into `.ilike('page_url', \`%${urlParam}%\`)` without escaping PostgreSQL `LIKE` wildcards (`%`, `_`), allowing substring wildcard matching within the already-authorized project.
  - `auth.controller.js:570` passes Google-verified `email` and `googleId` into `.or(...)`; escaping/quoting or validating characters provides defense in depth if Google claims ever include unusual email characters.

### 6. API Input Validation, Error Masking & Webhooks
- **FIXED (`452d5a0` / `0bb2405`):**
  - `app.js:162,167` caps JSON and `text/plain` bodies at `100kb`.
  - `visitor.controller.js:1457-1490` validates non-array object bodies and string types (`event`, `url`, `pageUrl`) in `trackEvent`.
  - `payment.controller.js:88-92` verifies Razorpay HMAC-SHA256 signatures with `crypto.timingSafeEqual`, validates `order.notes.userId === userId`, and guards null `razorpay` (`503 PAYMENT_NOT_CONFIGURED`).
  - `webhook.service.js:31-97,124-128` (`assertSafeWebhookTarget`) resolves DNS at delivery time (`dns.promises.lookup(..., { all: true })`), blocks loopback/RFC1918/IMDS (`169.254.169.254`)/CGNAT/IPv6 private IPs, enforces `https:`, and sets `fetch(..., { redirect: 'manual' })` against DNS-rebinding & redirect SSRF.
  - `middlewares/errorHandler.js:34-39` suppresses internal `>= 500` messages/codes in production (`NODE_ENV === 'production'`).
- **REMAINING NOTES:**
  - `user.controller.js:39` (`updateProfile`) uses `.select().single()` on `users` without explicit column projection, returning the full updated `users` row (including `password_hash` / `otp_code`).
  - Middleware responses in `app.js:152`, `csrf.js:31`, `auth.js:77`, `trackingCors.js:58`, and `rateLimiter.js:142` return `{ error, message? }` rather than `ApiResponse.fail` (`{ success: false, error, code }`).
  - `auth.controller.js` `register` / `verifyEmail` lack explicit string type guards before `validatePassword`/`code.length` (caught gracefully by `asyncHandler` -> `500` if non-string).

### 7. CORS Policy & Credential Separation
- **FIXED / VERIFIED:**
  - [`packages/server/src/config/origins.js`](../../packages/server/src/config/origins.js) maintains an explicit allowlist (`PRODUCTION_ORIGINS` + configured `FRONTEND_URLS`/`FRONTEND_URL`/`V1_FRONTEND_URL`/`V2_FRONTEND_URL`/`MARKETING_FRONTEND_URL` + dev localhost ports in non-prod only). Wildcards (`*`, `*.vercel.app`) are explicitly excluded.
  - `app.js:147-159` rejects disallowed browser origins on API routes with `403 CORS_ORIGIN_DENIED`.
  - [`packages/server/src/middlewares/trackingCors.js`](../../packages/server/src/middlewares/trackingCors.js) isolates `/api/track/*`, `/api/v1/track/*`, and `/api/v1/analytics/count` and never sets `Access-Control-Allow-Credentials: true` for customer-site origins.

### 8. Origin Verification & 0-Origin Grace vs `STRICT_ORIGIN_VERIFICATION`
- **FIXED / VERIFIED:**
  - [`packages/server/src/services/origin.service.js`](../../packages/server/src/services/origin.service.js) normalizes origins (`<scheme>://<hostname>[:port]`), verifies domain ownership via DNS TXT or `.well-known` verification files (`redirect: 'manual'`, `3500ms` timeout), enforces exact origin matches (never auto-authorizing subdomains), blocks `pending`/`blocked`/unregistered origins (`403`), and logs `NotificationService` + `ActivityLogService` security alerts.
  - `data-site="auto"` strictly requires a verified row in `project_origins` (`resolveProjectByVerifiedOrigin`).
- **REMAINING OPERATIONAL RISK:**
  - `STRICT_ORIGIN_VERIFICATION` defaults to `false` (`env.js:70-72`). Legacy projects with `0` rows in `project_origins` enter grace mode (emitting `X-WebPulse-Origin-Warning: unverified-fallback`), allowing `trk_*` ingestion until an origin is registered or `STRICT_ORIGIN_VERIFICATION=true` is enabled in production. Remember also that HTTP `Origin` headers are not secret credentials against non-browser bots.

### 9. Tracking ID Validation & Script XSS Prevention
- **FIXED (`8ba1efa`, `452d5a0`):**
  - Replaced raw template-string interpolation in `getTrackerScript` with [`packages/tracker/src/render.js`](../../packages/tracker/src/render.js) (`renderTrackerScript`).
  - Validates `:trackingId` with `isValidTrackingId` (`"auto"`, UUID, `trk_...`, `wpk_...`), escaping bootstrap JSON via `safeJsonLiteral` (`<`, `>`, `&`, `\u2028`, `\u2029`) inside an IIFE.
  - `resolveTrackerApiBaseUrl` (`visitor.controller.js:48-103`) validates `x-forwarded-host`/`host` and `x-forwarded-proto` strictly against allowlisted hosts (`CANONICAL_DOMAINS`, `env.backendUrl`, `env.frontendUrl`, `env.frontendUrls`, plus local hosts only when `NODE_ENV !== 'production'`), rejecting untrusted hosts with `400 INVALID_HOST`.

### 10. Rate Limiting & IP Trust Chain
- **FIXED (`452d5a0`):**
  - [`packages/server/src/utils/ip.js`](../../packages/server/src/utils/ip.js#L6-L15) fixed `getClientIp` to prefer `req.ip` (honoring `app.set('trust proxy', 1)` in `app.js:17`) rather than blindly trusting raw `x-forwarded-for`.
  - [`packages/server/src/middlewares/rateLimiter.js`](../../packages/server/src/middlewares/rateLimiter.js) enforces `limiter` (600/15m IP), `authLimiter` (20/15m IP), `credentialLimiter` (10/15m IP+email), `verificationLimiter` (8/15m IP+email), `apiPlanLimiter` (plan RPM; note `4x` multiplier in non-prod/non-test), and `consumeIngestionToken` (plan EPS & burst). Uses `ipKeyGenerator` from `express-rate-limit` v8 to normalize IPv6 `/56` subnets.
- **REMAINING OPERATIONAL RISK:**
  - All rate limiters (`express-rate-limit` default `MemoryStore`, `apiWindowStore` `Map`, and `ingestionBuckets` `Map`) are process-local in-memory stores. Counters reset on process restart and do not coordinate across multi-instance horizontal scaling (use a Redis store before multi-node scaling).

### 11. Ingestion Abuse, Quota Enforcement & Privacy Egress
- **FIXED / VERIFIED:**
  - `isBot` filters crawlers/headless traffic before database writes on public tracking calls.
  - `usageService.consumeEventQuota` atomically enforces monthly account limits and `event_id` deduplication via `consume_monthly_event_quota`.
  - `isIpAnonymizationEnabled` defaults to `true`, masking stored `ip_address` via `anonymizeIp` (`/24` IPv4, `/48` IPv6).
- **REMAINING PRIVACY / OPERATIONAL NOTES:**
  - `visitor.controller.js:258-277` (`getHighAccuracyGeo`) transmits raw un-truncated visitor IP addresses over HTTPS to third-party `https://ipwho.is` (cached 24h in-memory) and queries `https://api.ipify.org` when `ip` is localhost, before `anonymizeIp` masks the stored DB field. Update public privacy policies to reflect `ipwho.is` transient geo lookups or switch strictly to offline `geoip-lite`.
  - `requestCache` and `geoCache` are in-memory `Map`s (`10,000` / `5,000` entry bounds).

### 12. `sendBeacon` (`text/plain`) Parsing
- **FIXED / VERIFIED:**
  - `app.js:165-187` mounts `express.text({ type: 'text/plain', limit: '100kb' })` strictly on `['/api/track', '/api/v1/track']`, returning `400 INVALID_JSON` when malformed.
  - All other `/api/v1/*` routes only parse `application/json` and require `X-Requested-With` CSRF headers when using cookies, preventing `text/plain` simple-request CSRF attacks against authenticated endpoints.

### 13. Socket.IO Auth & `project_members`
- **FIXED (`452d5a0`):**
  - `server.js:14-30` validates `Origin` via `isAllowedOrigin` on both HTTP CORS and raw WebSocket upgrades (`allowRequest`).
  - [`packages/server/src/socket/visitorSocket.js`](../../packages/server/src/socket/visitorSocket.js):
    - `authenticateSocket` accepts cookies, `handshake.auth.token`, or `Bearer`, enforces `purpose === 'session'` and `isSessionActive(jti)`, and revalidates every 5 minutes (`Session expired`).
    - `join_project` (`L67-113`) verifies ownership (`user_id` or `owner_id`) **or** an active `project_members` row (`!membership.status || membership.status === 'active'`), returning `UNAUTHORIZED` otherwise.

### 14. Authorization & Entitlement Enforcement
- **FIXED / VERIFIED:**
  - [`packages/server/src/utils/projectAuth.js`](../../packages/server/src/utils/projectAuth.js) enforces project ownership or active `project_members` role rank (`viewer` < `analyst` < `editor`/`admin` < `owner`) across `analytics.controller.js`, `origin.controller.js`, `team.controller.js`, `share.controller.js`, `apiKey.controller.js`, `webhook.controller.js`, and `project.controller.js`.
  - `requireFeature` and `requireSurfaceAccess` (`middlewares/entitlements.js`) enforce server-side plan entitlements (`v2_beta` blocked on Nano/Lite, `webhooks` on Pro+, etc.).
  - `audit.controller.js` returns `403 AUDIT_IMMUTABLE` on `PUT`/`PATCH`/`DELETE` mutations.

### 15. Dependency Vulnerabilities (`npm audit`)
- **FIXED / VERIFIED:**
  - Pruned 22 unused frontend dependencies (`15` from `marketing`, `4` from `web-v2`, `3` from `web-v1`, `e979fbc`) and removed undeclared `node-fetch` in `telegram.service.js` (`452d5a0`).
  - Removed `continue-on-error: true` from `.github/workflows/dependency-review.yml` and aligned `.github/workflows/security.yml` to run `npm audit --omit=dev --audit-level=high` across the root lockfile (`21075d5`).
  - Resolved the `3` high-severity findings on `ws` (`8.0.0 - 8.22.2`, `GHSA-37g9-w4hg-h9qr` — *Memory exhaustion DoS via unbounded automatic pong responses*, pulled transitively via `socket.io-client` → `engine.io-client` → `ws`) by adding `"overrides": { "ws": "^8.23.2" }` in root [`package.json`](../../package.json) (matching `@webpulse/server`'s `engine.io` `ws@8.23.2`) and updating [`package-lock.json`](../../package-lock.json) so `ws` dedupes cleanly to `8.23.2`.
  - Verified `npm audit --omit=dev --audit-level=high` exits `0` (`found 0 vulnerabilities`).

### 16. Sensitive Logging & Docker Non-Root Configuration
- **FIXED / VERIFIED:**
  - `audit.service.js` (`sanitizeAuditMetadata`) redacts keys matching `(password|token|secret|key_hash|api_key|apikey|authorization|cookie|signature)` before persisting to `audit_logs`.
  - `linked-accounts.controller.js` strips `bot_token` before returning integration state.
  - [`packages/server/Dockerfile`](../../packages/server/Dockerfile) builds a multi-stage `node:22-alpine` image, installs `--omit=dev` workspace dependencies only, drops privileges via `USER node`, exposes port `3000`, and defines a `HEALTHCHECK` against `http://localhost:3000/health`.
  - [`docker-compose.yml`](../../docker-compose.yml) injects runtime configuration via environment substitution with zero hardcoded production secrets.
- **REMAINING LOGGING NOTES:**
  - `payment.controller.js:33` logs `console.log('Creating order for:', { userId, planId, amount })` and `email.service.js` logs recipient email addresses on dispatch (`L103, 135, 180, 220, 268, 302, 344`). Consider routing operational logs through a structured logger that omits/redacts PII (`email`) in production.
  - `user.controller.js:69` still uploads avatars to Cloudinary folder `'obs-tracker/avatars'` (legacy naming, non-security).
