# WebPulse Analytics — System Architecture Overview

WebPulse Analytics is an npm workspaces monorepo separating public marketing, two independent analytics consoles (`V1 Stable` and `V2 Beta`), a standalone browser tracking SDK (`@webpulse/tracker`), shared runtime contracts (`shared/*`), a long-lived Express 5 + Socket.IO server (`@webpulse/server`), and Supabase PostgreSQL migrations (`supabase/`).

- [1. System Topology Diagram](#1-system-topology-diagram)
- [2. Workspace Packages & Responsibilities](#2-workspace-packages--responsibilities)
- [3. Backend Architecture (`packages/server`)](#3-backend-architecture-packagesserver)
- [4. Real-Time Streaming (`Socket.IO`)](#4-real-time-streaming-socketio)
- [5. Tracking SDK & Ingestion Pipeline](#5-tracking-sdk--ingestion-pipeline)
- [6. Database & Row Level Security (`supabase/`)](#6-database--row-level-security-supabase)
- [7. Security Boundaries & Cross-Subdomain SSO](#7-security-boundaries--cross-subdomain-sso)
- [8. Canonical Domains & Deployment Mapping](#8-canonical-domains--deployment-mapping)

---

## 1. System Topology Diagram

```mermaid
flowchart LR
    Visitor["Tracked Visitor Browser"] -->|"GET /api/v1/track/script.js or cdn.webpulseanalytics.tech/tracker.js"| SDK["@webpulse/tracker<br/>(Zero-Dep Browser SDK)"]
    Visitor -->|"POST /api/v1/track/events<br/>(fetch keepalive / sendBeacon)"| API["@webpulse/server<br/>(Express 5 + Socket.IO :3000)"]

    Marketing["Marketing Site<br/>packages/marketing (:5174)"] -->|"Portals: /login, /beta/*"| V1
    V1["Stable V1 Console<br/>packages/web-v1 (:5173)"] <-->|"REST /api/v1/* + Socket.IO WS"| API
    V2["Beta V2 Observatory<br/>packages/web-v2 (:5175)"] <-->|"REST /api/v1/* + Socket.IO WS"| API

    Shared["shared/*<br/>(@webpulse/types, constants, utilities)"] -.->|"Pure Contracts & Helpers"| V1
    Shared -.-> V2
    Shared -.-> Marketing
    Shared -.-> API
    SDK -.->|"renderTrackerScript()"| API

    API -->|"Service Role (@supabase/supabase-js)"| DB[("Supabase PostgreSQL 17<br/>(30 Tables, RLS Enabled)")]
```

---

## 2. Workspace Packages & Responsibilities

| Workspace | Directory | Package Name | Port | Role |
| :--- | :--- | :--- | :---: | :--- |
| **Marketing** | `packages/marketing` | `webpulse-marketing` | `5174` | Public Editorial Noir website: landing, pricing, features, blog, docs, legal, portal redirects |
| **Stable V1** | `packages/web-v1` | `webpulse-v1` | `5173` | Production analytics console (v0 Studio Monochrome theme, Razorpay billing, project management) |
| **Beta V2** | `packages/web-v2` | `webpulse-v2` | `5175` | Opt-in Observatory V2 dashboard (`v2_beta` surface entitlement for Pro/Max/Enterprise, 15+ analytics views, 3D globe) |
| **Server** | `packages/server` | `@webpulse/server` | `3000` | Long-lived Express 5 + Socket.IO API, tracking ingestion, billing, quotas, webhooks, retention cleanup |
| **Tracker SDK** | `packages/tracker` | `@webpulse/tracker` | — | Standalone browser collector (`tracker.js` / `tracker.min.js`) and XSS-safe `renderTrackerScript` helper |
| **Types** | `shared/types` | `@webpulse/types` | — | Shared TypeScript/JSDoc `Database` types across 30 `public.*` tables & 16 Postgres RPCs |
| **Constants** | `shared/constants` | `@webpulse/constants` | — | Single source of truth for 5-tier `PLANS`, `CANONICAL_DOMAINS`, `TRACKING_ROUTES`, `API_ROUTES`, ID regexes |
| **Utilities** | `shared/utilities` | `@webpulse/utilities` | — | Pure helpers: `getCanonicalAppUrl`, `getSafeReturnUrl`, `normalizeOrigin`, `isSafeApiKey`, `generateTrackingSnippets` |

### V1 vs V2 Isolation

- `packages/web-v1` and `packages/web-v2` maintain independent React 19 + Vite 7 builds, routes, design tokens, and Vercel deployments (`web-pulse-analytics` and `web-pulse-analytics-beta`).
- Both consoles consume the same `@webpulse/server` `/api/v1/*` API and `@webpulse/constants` plan entitlements (see [Subscription Plans & Entitlements](plans.md)).
- Neither frontend instantiates a privileged Supabase client or queries Postgres directly; all data access flows through `@webpulse/server`.

---

## 3. Backend Architecture (`packages/server`)

Key modules under `packages/server/src/`:

- **`server.js`:** Boots the HTTP server (`env.port`, default `3000`), binds Socket.IO (`cors` + raw-upgrade `allowRequest` using `isAllowedOrigin`), exposes `global.io`, initializes `setupVisitorSocket(io)`, and runs hourly `NotificationService.cleanup()` and `RetentionService.cleanupExpiredData()` intervals.
- **`app.js`:** Configures `trust proxy: 1`, Helmet 8 (COOP `same-origin-allow-popups` + dynamic CSP derived from `SUPABASE_URL`, canonical domains, and configured origins), `cookieParser()`, `csrf` (`X-Requested-With` on non-GET cookie routes), `apiCors` (strict allowlist returning `403 CORS_ORIGIN_DENIED` on unknown origins), `express.json({ limit: '100kb' })`, `express.text({ type: 'text/plain', limit: '100kb' })` on `/api/track` and `/api/v1/track`, mounts `/api/v1`, `/api/track`, `GET /health`, `GET /`, `notFound`, and `errorHandler`.
- **`config/`:** `env.js` (fast-fail checks on `JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`; skips `.env` load when `NODE_ENV === 'test'`), `origins.js`, `plans.js` (re-exporting `@webpulse/constants`), `supabase.js`, `razorpay.js`.
- **`middlewares/`:** `auth.js` (`resolveSession`), `csrf.js`, `trackingCors.js`, `rateLimiter.js`, `entitlements.js` (`requireFeature`, `requireSurfaceAccess`), `upload.js` (Multer 5 MB image filter), `errorHandler.js`.
- **`controllers/` & `services/`:** Auth, analytics, projects, origins, teams, shared reports, API keys, webhooks (with delivery-time DNS SSRF guard), payments/receipts, notifications, activity logs, audit logs, alpha flags, retention, and usage quotas.
- **`utils/`:** `ApiResponse.js`, `asyncHandler.js`, `ip.js` (`req.ip` + `/24` IPv4 / `/48` IPv6 anonymization), `jwt.js` (`purpose` claims + `jti`), `origin.js`, `projectAuth.js`, `uuid.js`, `validators.js`.

---

## 4. Real-Time Streaming (`Socket.IO`)

- **Origin enforcement (`server.js`):** Both Socket.IO `cors` and `allowRequest` validate the request `Origin` via `isAllowedOrigin` (`packages/server/src/config/origins.js`), preventing unauthorized cross-origin WebSocket upgrades.
- **Socket authentication (`src/socket/visitorSocket.js`):** `authenticateSocket` extracts JWTs from HttpOnly cookies, `handshake.auth.token`, or `Authorization: Bearer`, verifies `purpose === 'session'` and `user_sessions` revocation via `isSessionActive(jti)`, and revalidates every 5 minutes (disconnecting revoked sessions with `Session expired`).
- **Rooms & authorization:** Sockets auto-join `user_${userId}` for account-level `usage_update` and `new_notification` events. Joining `project_${projectId}` via `join_project` verifies either direct project ownership (`user_id` / `owner_id`) or active `project_members` membership before allowing `visitor_update` or `activity_new` broadcasts.

---

## 5. Tracking SDK & Ingestion Pipeline

1. **Delivery:** Customer sites load either `https://cdn.webpulseanalytics.tech/tracker.js` (`dist/tracker.min.js`) or `GET /api/v1/track/script.js` / `/api/v1/track/:trackingId/script.js` (plus legacy `/api/track/*`). `@webpulse/server` invokes `@webpulse/tracker`'s `renderTrackerScript`, validating `trackingId` and resolving `apiBaseUrl` strictly against allowlisted hosts (`resolveTrackerApiBaseUrl`).
2. **Client Collection:** The browser SDK sets zero cookies and zero `localStorage` keys, supports `data-site="auto"`, `window.tracker.q` replay, SPA history hooks (`pushState`/`replaceState`/`popstate`), `1000ms` duplicate pageview suppression, and `fetch(..., { keepalive: true })` with `navigator.sendBeacon` fallback.
3. **Ingestion & Enrichment (`visitor.controller.js`):**
   - `trackingCors` handles public non-credentialed CORS.
   - `express-rate-limit` (`600/15m`) + per-project token bucket (`consumeIngestionToken`) throttle floods.
   - `isBot` filters crawlers/headless traffic before DB writes (bypassed for authenticated server-side `wpk_*` calls).
   - `originService.validateIngestionOrigin` enforces exact verified `project_origins` (with optional legacy 0-origin grace mode unless `STRICT_ORIGIN_VERIFICATION=true`).
   - `usageService.consumeEventQuota` atomically enforces monthly account quotas and `event_id` deduplication via Postgres RPC `consume_monthly_event_quota`.
   - Geo enrichment (`ipwho.is` HTTPS lookup cached 24h + offline `geoip-lite` fallback), `ua-parser-js` parsing, and IP anonymization (`anonymize_ip`) complete before inserting into `visitors`, `sessions`, `page_views`, `events`, `analytics_daily`, and `counters`.

See [Tracker SDK Guide](../tracking/sdk-guide.md) and [API Reference](../tracking/api-reference.md).

---

## 6. Database & Row Level Security (`supabase/`)

- **Schema:** 30 `public.*` tables, 16 RPC functions, and 13 chronological additive migrations in [`supabase/migrations/`](../../supabase/migrations/). See [Database Schema](../database/schema.md) and [Database Migrations](../database/migrations.md).
- **RLS:** All 30 `public.*` tables enable PostgreSQL RLS (`20261001000005`, `20261008000001`, and later feature migrations) as defense-in-depth alongside `@webpulse/server` authorization (`service_role`). See [RLS Policies](../database/rls-policies.md).
- **Local Bootstrap:** [`supabase/config.toml`](../../supabase/config.toml) + [`supabase/development_full_schema.sql`](../../supabase/development_full_schema.sql) + local-only [`supabase/seed.sql`](../../supabase/seed.sql).

---

## 7. Security Boundaries & Cross-Subdomain SSO

- **Session Model:** `auth.controller.js` issues 7-day `HttpOnly` JWTs (`SameSite=Lax`, `Secure` in production, `COOKIE_DOMAIN=.webpulseanalytics.tech` in prod) tracked in `public.user_sessions` (`jti`). Frontends keep only a non-sensitive UI hint (`localStorage['webpulse:session']`) and never touch JWT tokens in JS.
- **CSRF & Origin Isolation:** Non-GET `/api/v1/*` cookie requests require `X-Requested-With`; credentialed CORS (`apiCors`) permits only explicitly allowlisted origins.
- **Complete Security Review:** See [Security Audit & Posture](../security/security-audit.md).

---

## 8. Canonical Domains & Deployment Mapping

| Surface | Production URL | Vercel Project / Host | Local Dev URL |
| :--- | :--- | :--- | :--- |
| **Marketing Site** | `https://webpulseanalytics.tech` (`www`) | Vercel `web-pulse-analytics-marketting` | `http://localhost:5174` |
| **Stable V1 Console** | `https://app.webpulseanalytics.tech` | Vercel `web-pulse-analytics` | `http://localhost:5173` |
| **Beta V2 Observatory** | `https://beta.webpulseanalytics.tech` | Vercel `web-pulse-analytics-beta` | `http://localhost:5175` |
| **Backend API & WS** | `https://api.webpulseanalytics.tech` | Persistent Node 22 Host / Docker | `http://localhost:3000` |
| **Tracker CDN** | `https://cdn.webpulseanalytics.tech/tracker.js` | Static CDN (`@webpulse/tracker`) | Docker `--profile cdn` (`:8080`) |
