# WebPulse Analytics — Current-State Architecture Audit

**Audit Baseline Commit:** `0bb24059221a9c13ee9d6775fc2ceacc5b1305cf` (`0bb2405` on `development`)  
**Scope:** Read-only repository, frontend, backend, tracking SDK, CI/CD, deployment, and database (SQL + live Supabase metadata) baseline prior to Phase 2 monorepo restructuring.

---

## 1. Repository Layout & Git State

### 1.1 Git Branch, Tag, and Tracking Status

| Ref / Metric | Observed State | Notes |
| --- | --- | --- |
| Checked-out branch | `development` @ `0bb2405` | Synced 1:1 with `origin/development` (`0bb2405`) |
| Local `main` | `d8eb0de` | **80 commits behind** `origin/main` (`2263b71`, Merge PR #117) |
| `origin/main` vs `development` | Diverged at `7844c28` | `origin/main` has +11 commits; `development` has +19 commits |
| Git tags (`git tag -l`) | None (0 tags) | `.github/workflows/release.yml` triggers on `v*.*.*`, never tagged |
| Other branches (`beta`, `v1`, `v2`, `v1-dev`, `v2-dev`, `chore/monorepo-restructure`) | Do **not** exist | Referenced in stale docs and CI workflows |
| Working tree untracked (non-ignored) | 0 files | `git status --short --untracked-files=all` is empty |
| Tracked secrets / build outputs / logs | 0 files | Only `*.env.example` and `*.env.local.example` are tracked |
| Git stash / checkpoint refs | `refs/stash`, `refs/codex/turn-diffs/...` | Present locally |

### 1.2 Top-Level Files & Directory Inventory

| Path | Tracking Status | Size / Count | Current Role & Observations |
| --- | --- | --- | --- |
| `apps/v1/` | Tracked | 122 files | Stable V1 dashboard (`webpulse-v1`) |
| `apps/v2/` | Tracked | 158 files | Beta V2 observatory dashboard (`webpulse-v2`) |
| `apps/marketing/` | Tracked | 112 files | Public marketing site (`webpulse-marketing`) |
| `backend/` | Tracked | Express + Socket.IO API | Shared REST API, ingestion, tracker SDK, WebSocket server |
| `supabase/` | Tracked | 13 SQL files | `development_full_schema.sql` + 12 files in `supabase/migrations/` |
| `docs/` | Mixed | 24 tracked, 38 ignored | 20 top-level `.md`, `images/README.md`, 3 `superpowers/` docs; `docs/qa-evidence/` (38 PNGs) ignored |
| `scripts/` | Tracked | 2 files | `check-migrations.mjs`, `check-syntax.mjs` |
| `.github/` | Tracked | 20 files | 11 workflows, 4 issue templates, PR template, `CODEOWNERS`, `dependabot.yml`, `FUNDING.yml`, `labels.yml` |
| `assets/brand/` | Tracked | 13 files (1.17 MB) | Canonical brand logos/icons; `README.md` references `assets/brand/logo.png` |
| `public/` | Tracked | 13 files (1.17 MB) | **100% SHA-256 duplicate** of `assets/brand/`; unreferenced in tracked code |
| `Pixel Pulse W Logo.png` | Tracked | 737,132 B | **3rd identical copy** of `public/Pixel Pulse W Logo.png` & `assets/brand/Pixel Pulse W Logo.png` |
| `package.json` | Tracked | 37 lines | `webpulse-analytics-monorepo` v`1.0.0`, `private: true`, **no `workspaces`**, delegates via `npm --prefix` |
| `.env.example` | Tracked | 56 lines | Backend-only env template (`PORT=3000`, no `VITE_*` variables) |
| `AGENT.md` | Tracked | 1,051 lines (62.9 KB) | Concatenates Nov-22 remediation tasks (`T1`–`T10`) + pasted ChatGPT architecture blueprint with inline CSS/SVG |
| `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `DESIGN.md`, `SECURITY.md`, `SUPPORT.md`, `CODE_OF_CONDUCT.md`, `LICENSE`, `.editorconfig`, `.gitattributes`, `.gitignore`, `.gitleaks.toml` | Tracked | Root docs & config | Governance, design system (`DESIGN.md`), LF line endings, Gitleaks placeholder allowlist |
| `HANDOFF.md`, `REDESIGN-HANDOFF.md` | Ignored (`!!`) | 8.9 KB / 16.3 KB | Stale pre-cleanup and V2 redesign handoff markdown files |
| `run.sh`, `run.bat` | Ignored (`!!`) | 2.5 KB / 3.2 KB | Local dev runners hardcoding `backend`, `apps/marketing`, `apps/v1`, `apps/v2` |
| `demo/` | Ignored (`!!`) | 22 files (1.3 MB) | HTML/CSS/JS UI redesign export (`dd/`, `org.html`, `.zip`, `DESIGN-HANDOFF.md`) |
| `egm/` | Ignored (`!!`) | 10 files (0.16 MB) | Nov 5–6 API Monitoring Engine concept/review drafts |
| `report/` | Ignored (`!!`) | 44 files (10.93 MB) | Playwright & backend QA scripts, reports, and 35 screenshots |
| `todos/` | Ignored (`!!`) | 7 files (0.06 MB) | Dashboard UX review notes (`DASHBOARD_ACTIVITY.md` is 0 bytes) |
| `video/`, `brag-output-2026-10-19-114749/` | Ignored (`!!`) | 27 / 50 files (38.1 MB total) | Hyperframes launch video projects, snapshots, and `brag.mp4` |
| `.agents/` | Ignored (`!!`) | 296 files (15.83 MB) | Local agent role prompts, `review-and-commit`, and `brag` audio/SFX assets |
| `test-prebuilt/` | Untracked (not ignored) | 0 files, 0 dirs | Empty leftover local directory |
| `apps/*/{.env*,.vite,dist,*.log}`, `backend/{.env*,boot-test.log}` | Ignored (`!!`) | Local runtime artifacts | Local env files, Vite caches, `dist/` builds, `apps/v2/build*.log`, `backend/boot-test.log` |

**Missing root artifacts vs target monorepo layout:** No `packages/` directory, no `shared/` directory, no `AGENTS.md` (only `AGENT.md`), no `docker-compose.yml` (despite `docs/rollback.md` referencing `docker compose`), no `VERSION` file, no `.npmrc`, no `docs/architecture/`, `docs/development/`, `docs/deployment/`, `docs/database/`, `docs/tracking/`, or `docs/security/` hierarchy, and no `supabase/config.toml` or `supabase/seed.sql`.

---

## 2. Application Entry Points & Frontend Architecture

All three frontend packages are standalone React 19 + Vite 7 + Tailwind CSS 3.4 single-page applications with independent `package.json`, `package-lock.json`, `vite.config.js`, `tailwind.config.js`, `postcss.config.js`, `eslint.config.js`, and `vercel.json`.

### 2.1 Application Summary

| App | Package Name (`version`) | Entry Files | Dev Port | Vite Proxy Targets (`BACKEND_URL \|\| http://localhost:3000`) | Design System |
| --- | --- | --- | --- | --- | --- |
| `apps/v1` | `webpulse-v1` (`1.0.0`) | `index.html`, `src/main.jsx`, `src/App.jsx` | `5173` | `/api/v1`, `/api/track`, `/socket.io` (`ws: true`) | Studio Monochrome (`DESIGN.md`) + View Transitions |
| `apps/v2` | `webpulse-v2` (`2.0.0-beta.1`) | `index.html` (`.app-preloader`), `src/main.jsx`, `src/App.jsx` | `5175` | `/api/v1`, `/api/track` (**missing `/socket.io`**) | Playground Studio (`src/styles/theme.css`, `app.css`) |
| `apps/marketing` | `webpulse-marketing` (`1.0.0`) | `index.html` (`class="dark"`), `src/main.jsx`, `src/App.jsx` | `5174` | `/api/v1`, `/api/track` (no `/socket.io`) | Editorial Noir (`noir.*`, `mono.*`) |

### 2.2 Route Inventory

- **`apps/v1/src/App.jsx`:**
  - Public: `/share/:shareToken`, `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/auth/google/callback`, `*` (`NotFound`).
  - Authenticated (`PrivateRoute` + `Layout`): `/` -> `/dashboard`, `/dashboard`, `/dashboard/projects`, `/dashboard/projects/:idOrName/:tab?`, `/dashboard/api-key`, `/dashboard/billing`, `/dashboard/settings/:tab?`, `/dashboard/projects/:idOrName/activity`, `/dashboard/activity`.
  - Marketing redirects (`ExternalRedirect`): `/pricing`, `/blog`, `/features`, `/about`, `/contact`, `/api`, `/integrations`, `/docs/*`, `/community`, `/help`, `/security`, `/privacy`, `/terms`, `/cookies`.
- **`apps/v2/src/App.jsx`:**
  - Wraps app in `ProjectProvider`; `Layout.jsx` enforces `user?.entitlements?.access?.v2_beta !== false` gate (rendering upgrade/redirect prompt to `https://app.webpulseanalytics.tech/dashboard*` if denied).
  - Same public/auth routes + `/share/:shareToken` and marketing `ExternalRedirect` routes (except `/integrations` is internal).
  - Extended dashboard routes: `/dashboard`, `/dashboard/visitors`, `/dashboard/sessions`, `/dashboard/pages`, `/dashboard/events`, `/dashboard/events/:name`, `/dashboard/sources`, `/dashboard/geography`, `/dashboard/live`, `/dashboard/alerts`, `/dashboard/projects`, `/dashboard/projects/:idOrName/:tab?`, `/dashboard/projects/:idOrName/activity`, `/dashboard/activity`, `/dashboard/api-key`, `/dashboard/api-keys`, `/dashboard/billing`, `/dashboard/settings`, `/dashboard/settings/:tab`, `/dashboard/integrations`, plus aliases `/api-keys`, `/api-key`, `/integrations`.
- **`apps/marketing/src/App.jsx`:**
  - Public pages: `/`, `/pricing`, `/features`, `/blog`, `/about` -> `/community`, `/contact` -> `/help`, `/community`, `/help`, `/security`, `/privacy`, `/terms`, `/cookies`, `/api`, `/integrations`, `/docs/*` (12 doc pages), `*` (`NotFound`).
  - Portal redirects: `V1Redirect` (`/login`, `/register`, `/dashboard/*`, `/v1/*`), `V2BetaRedirect` (`/beta/login`, `/beta/register`, `/beta`, `/beta/*`).

### 2.3 Frontend Implementation Gaps & Divergences

- **TypeScript & ESLint mismatch:** All 3 apps ship `.ts`/`.tsx` files (`src/lib/utils.ts` in all 3, `src/components/ui/sparkles.tsx` in V1/V2) and `@types/react` / `@types/react-dom`, yet **none have a `tsconfig.json`**, and `eslint.config.js` restricts linting to `files: ['**/*.{js,jsx}']`.
- **V1 vs V2 behavior parity:**
  - **Billing:** `apps/v1/src/pages/Billing.jsx` integrates Razorpay checkout (`checkout.razorpay.com/v1/checkout.js`, `/payment/order`, `/payment/verify`, `/payment/downgrade`, `/payment/history`). `apps/v2/src/pages/Billing.jsx` is a stub (toast-only `handleUpgrade`, dummy `$0.00` invoices, `eventsUsed || 4` fallback).
  - **V2 mocks:** `apps/v2/src/lib/supabase/alerts.js` and `apiKeys.js` are `localStorage` mocks (`webpulse_alerts`, `webpulse_api_keys`) rather than Supabase or backend calls; V2 `TeamSection.jsx`, `AlertsSection.jsx`, `IntegrationsSection.jsx` are static placeholders. `apps/v2/src/lib/dataService.js` fetches `GET /analytics/overview` exclusively from Express (contradicting the stale `REDESIGN-HANDOFF.md` claim of direct Supabase-first queries).
  - **Socket.IO:** V1 `utils/api.js` defaults socket origin to `http://localhost:3000`, whereas V2 and Marketing `utils/api.js:51` still fall back to `http://localhost:5000`. V2 `Layout.jsx` passes `socket: socketRef.current` via `<Outlet context>` (always `null` on first mount).
  - **Project Pinning (`is_pinned`):** `apps/v1/src/components/Layout.jsx:41,204,537-567` filters `projects.filter(p => p.is_pinned)` for the sidebar "Pinned domains" section, but **neither V1 nor V2 exposes any UI control calling `PUT /api/v1/projects/:id/pin`**. V2 has zero `is_pinned` references.

---

## 3. Dependency Relationships & Code Duplication

- **No root workspaces:** Root `package.json` runs `npm --prefix apps/...` and `npm --prefix backend ...`. Local `node_modules/` directories are currently absent across root, `apps/*`, and `backend/`.
- **Lockfile / version skew:** `apps/v1` and `apps/marketing` lock `vite@7.3.7`; `apps/v2` locks `vite@7.3.6`. All three `package-lock.json` files show stale root `"version": "0.0.0"`.
- **Unused / undeclared dependencies:**
  - `apps/marketing`: **15 of 22 dependencies are unused** in `src/` (only `clsx`, `lucide-react`, `react`, `react-dom`, `react-router-dom`, `react-syntax-highlighter`, `tailwind-merge` are used).
  - `apps/v2`: `@supabase/supabase-js@^2.117.2` is declared and locked but **never imported**.
  - `apps/v1` & `apps/v2`: `gsap`, `prop-types`, `react-globe.gl`, `react-is` are unused (`@tsparticles/*` and `motion` are only used by dead `src/components/ui/sparkles.tsx`).
  - `backend`: `backend/src/services/telegram.service.js` imports `node-fetch`, which is **omitted from `backend/package.json`** and only resolves via `gaxios` hoisting in `backend/package-lock.json`.
- **Duplicated source files across `apps/`:**
  - Identical across all 3: `src/lib/utils.ts`, `src/hooks/useInView.js`, `src/components/ScrollToTop.jsx`, `src/assets/{404-island.png,react.svg,world-110m.json}`.
  - Identical between V1 & V2: `GoogleAuth.jsx`, `ProjectCard.jsx` (dead), `ThemeToggle.jsx`, `UsageBar.jsx` (dead in V2), `components/dashboard/NetworkGlobe.jsx`, `components/ui/sparkles.tsx` (dead), `hooks/useProjectData.js`, `hooks/useProjectSocket.js`.
  - Identical between V1 & Marketing: `PageTransition.jsx`, `Reveal.jsx`, `data/marketingNav.js` (dead in V1).
  - Diverged duplicates: `utils/api.js`, `utils/auth.js` (plus `getCanonicalAppUrl` duplicated across `AuthShell.jsx`, `ExternalRedirect.jsx`, `Header.jsx`, `NotFound.jsx`, `marketing/src/utils/urls.js`), `utils/snippetGenerator.js`, `data/plans.js`.
  - Static public duplication: `apps/v1/public/` and `apps/v2/public/` contain unused `blog/*` and `docs/*`, `Pixel Pulse W Logo.png`, and `robots.txt` / `sitemap.xml` pointing to `https://obs-real-time-tracker.vercel.app/`.

---

## 4. Backend Architecture (`backend/`)

### 4.1 Entry Points & Middleware Stack

- **Runtime:** ESM (`"type": "module"`), Express `5.2.1`, Socket.IO `4.8.3`, Node 22 target (`backend/package.json`).
- **`backend/src/server.js`:** Creates HTTP server from `createApp()`, binds Socket.IO (`cors` + `allowRequest` via `isAllowedOrigin`, `transports: ['websocket', 'polling']`), assigns `global.io`, calls `setupVisitorSocket(io)`, listens on `env.port` (`process.env.PORT || 5000`), and schedules hourly (`setInterval`) `NotificationService.cleanup()` and `RetentionService.cleanupExpiredData()`.
- **`backend/src/app.js` middleware order:**
  1. `app.set('trust proxy', 1)`
  2. `helmet`: sets `Cross-Origin-Opener-Policy: same-origin-allow-popups`; dynamic CSP (`img-src`, `connect-src`) deriving `env.supabaseUrl` hostname + `*.webpulseanalytics.tech` + `configuredFrontendOrigins` + dev `localhost`/`127.0.0.1` when `NODE_ENV !== 'production'`.
  3. `cookieParser()`
  4. `csrf.js`: enforces `X-Requested-With` on non-GET/HEAD/OPTIONS cookie-auth requests; exempts `Authorization` header and `isTrackingPath(req.path)` (`/api/track*`, `/api/v1/track*`, `/api/v1/analytics/count*`). (Redundantly mounted again in `routes/v1/index.js`.)
  5. `apiCors`: credentialed CORS allowlist (`allowedOrigins` in `backend/src/config/origins.js`: 5 canonical `webpulseanalytics.tech` origins + `env.frontendUrls` + dev ports `5173–5175`/`4173–4175`); unknown browser origins receive `403 CORS_ORIGIN_DENIED`. Skips `isTrackingPath`.
  6. Body parsers: `express.json({ limit: '100kb' })`, plus `express.text({ type: 'text/plain', limit: '100kb' })` + JSON parsing on `/api/track` and `/api/v1/track` (returns `400 INVALID_JSON` on parse failure).
  7. Route mounting: `/api/v1` (`routes/v1/index.js`) and `/api/track` (`routes/v1/track.routes.js`), plus `GET /` (`"WebPulse Analytics API is running..."` — **no JSON `/health` endpoint**).
  8. `notFound` + `errorHandler` (`middlewares/errorHandler.js`).
- **Additional middleware & clients:**
  - `auth.js` (`resolveSession`): validates JWT (`cookies.token` or `Bearer`), verifies `purpose === 'session'` and `user_sessions` revocation (fails open if `user_sessions` missing), attaches `normalized_plan` and `entitlements`.
  - `rateLimiter.js`: `limiter` (600/15m IP), `authLimiter` (20/15m IP), `credentialLimiter` (10/15m IP+normalized email), `verificationLimiter` (8/15m IP+normalized email), in-memory `Map` `apiPlanLimiter` (4x outside prod/test), in-memory `Map` `consumeIngestionToken`.
  - `entitlements.js`: `requireFeature`, `requireSurfaceAccess` (inspects `X-WebPulse-App` or `Origin`/`Referer`).
  - `upload.js`: Multer `memoryStorage`, 5 MB, `image/*`.
  - `supabase.js`: service-role client (`SUPABASE_URL` + `SUPABASE_SERVICE_KEY`).
  - `razorpay.js`: optional client (`null` if keys missing).
  - Unmounted dead modules: `log.middleware.js` (`autoLog`) and `routes/{auth,project,track,user,visitor}.routes.js`.

### 4.2 REST & Socket.IO Surface

- **Public Tracking (`/api/track/*` and `/api/v1/track/*` via `trackingCors`):**
  - `GET /script.js`, `GET /tracker.js`, `GET /:trackingId/script.js` -> `visitorController.getTrackerScript`
  - `POST /events` -> `visitorController.trackEvent`
  - `POST /:trackingId` -> `visitorController.trackVisitorPublic`
  - `GET /:trackingId` -> `visitorController.getVisitorCountPublic`
  - `OPTIONS /events`, `/script.js`, `/tracker.js`
- **Public Analytics:** `OPTIONS|GET /api/v1/analytics/count` -> `visitorController.getEventCount`.
- **Authenticated `/api/v1/*` groups:**
  - `/auth/*`: `POST /register`, `/login`, `/logout`, `/verify-email`, `/resend-verification`, `/forgot-password`, `/reset-password`, `/google-login`; `GET /session`, `/me`, `/surface-access`.
  - `/projects/*`: CRUD, `GET|PUT /:id/settings`, `PUT /:id/pin` (`togglePin`), `PATCH /:id/archive`, `POST /:id/regenerate-token`, `POST|DELETE /:id/share-token`, `GET /:id/verify`, `GET /share/:shareToken` (public), `/origins*`, `/members*`, `/invitations*`, `/share-reports*`, `/:id/analytics/*`, `/api-keys*`, `/webhooks*`.
  - `/analytics/*`: `GET /overview`, `/organization`, `/globe`, `/projects/:id/{overview,traffic,pages,activity,sources,countries,devices,globe,export}`.
  - `/usage` (`GET /`), `/notifications`, `/activity`, `/payment` (`/plans`, `/order`, `/verify`, `/history`, `/receipt/:id`, `/downgrade`, `/receipt/:id/email`), `/user` (`/profile`, `/avatar`, `/password`, `/sessions`, `/notifications`, `/linked-accounts*`), `/meta`, `/plans` (`routes/plan.routes.js`), `/audit-logs`, `/alpha`.
- **Socket.IO (`src/socket/visitorSocket.js`):**
  - Handshake validates `cookie.token` / `handshake.auth.token` / `Bearer` + `purpose === 'session'` + `isSessionActive(jti)`, revalidates every 5m (`error` `'Session expired'`).
  - Auto-joins `user_${id}`; handles `join_project` (checks `projects.user_id === socket.user.id` only — excludes `project_members`) -> `project_${projectId}` and `leave_project`.
  - Emits: `visitor_update`, `usage_update`, `new_notification`, `activity_new`.

---

## 5. Database Architecture (Repository SQL vs Live Supabase)

### 5.1 Repository Migrations & Schema Files

12 migration files exist in `supabase/migrations/` (`20261001000001` through `20261130000002`), statically validated by `scripts/check-migrations.mjs`. `supabase/development_full_schema.sql` stops at `20261020000001` and contradicts later migrations. `backend/supabase_types.ts` is corrupted (2 lines containing a CLI install prompt `Need to install the following packages: supabase@2.84.5`).

### 5.2 Live Supabase State (`brjltpxgthgjiaufycvc`)

Read-only inspection via Supabase MCP on project `brjltpxgthgjiaufycvc` (Postgres `17.6.1.063`, `ACTIVE_HEALTHY`, `ap-northeast-1`; second account project `uwcsbwsfhvjlulsugxxf` is unrelated `makitdev-crm`, `INACTIVE`) established:

- **`supabase_migrations.schema_migrations` has 7 recorded entries:**
  - `20261001063232` (`20261001000001_core_schema`)
  - `20261001063304` (`20261001000002_analytics_tables`)
  - `20261001063334` (`20261001000003_indexes`)
  - `20261001063419` (`20261001000004_analytics_functions`)
  - `20261001063700` (`20261001000005_rls_security`)
  - `20261010190100` (`fix_security_and_performance_linter`)
  - `20261011182612` (`refresh_seed_analytics_timestamps`)
- **Unapplied repo migrations:** `20261020000001_user_sessions.sql` through `20261130000002_update_users_plan_check.sql` (6 files) are **not recorded/applied** in `brjltpxgthgjiaufycvc`.
- **Live tables/columns present vs missing:**
  - `public.projects.is_pinned` (nullable `boolean`, default `false`), `allowed_origins`, `timezone`, `notifications`, `target_url`, `is_active`, and `share_token` **already exist live**, despite `is_pinned`, `timezone`, and `notifications` missing from `supabase/migrations/` and `development_full_schema.sql`.
  - Live `projects` lacks `archived_at`.
  - Live DB lacks 10 newer tables defined in unapplied migrations: `user_sessions`, `project_origins`, `ingested_events`, `shared_reports`, `project_invitations`, `alpha_feature_usage`, `webhooks`, `webhook_deliveries`, `scheduled_reports`, `custom_dashboards`.
  - Live `plans` retains the 4-row pre-Nano schema (`price_inr`, `price_usd`, `monthly_events`, `max_projects`, `storage_limit`, `retention_days`, `allowed_origins`, `refresh_rate`, `live_logs`, `email_integrity`, `share_report`, `features`, `description`, `updated_at`).
  - Live `usages` has `(id, created_at, updated_at, project_id, month, views)`.
  - Live `payments` has RLS enabled with policy `"Service role full access"`.
  - `storage.buckets` is null (0 buckets). Installed extensions: `pgcrypto` (`extensions`), `uuid-ossp` (`extensions`), `pg_cron` (`pg_catalog`), `pg_stat_statements` (`extensions`), `supabase_vault` (`vault`).

### 5.3 Repo vs Code & Schema Drift

- **Fresh DB bootstrap broken:** 11 pre-existing tables (`users`, `plans`, `projects`, `visitors`, `page_views`, `counters`, `usages`, `activity_logs`, `audit_logs`, `notifications`, `payments`) have no `CREATE TABLE` in `supabase/migrations/`.
- **`development_full_schema.sql` & `20261124000001` conflict with live `plans`/`usages`/`notifications`:** `development_full_schema.sql` defines `plans` with `price`/`interval`/`visitor_limit`/`project_limit`/`allowed_origins_limit` (which `20261124000001` also uses), `usages` with `event_type`/`period` instead of `(project_id, month, views)`, `notifications.read` instead of `is_read`, and `RETURNS TABLE(...)` on 8 RPCs that migrations define as `jsonb`.
- **Backend SQL references missing from repo schema:** `users.{bio,timezone,language,job_title,notification_preferences,linked_accounts,storage_used,storage_limit}`, `projects.{is_pinned,timezone,notifications,plan}`, `visitors.{user_id,utm_source,utm_medium,utm_campaign}` and `onConflict: 'session_id'` unique constraint, `page_views.user_id`, `audit_logs.metadata`, `activity_logs.{details,status,ip_address,session_id,resource,user_agent}`.
- **Frontend access model:** All 3 frontend apps call Express exclusively; none query Supabase directly. Because backend uses custom `public.users` JWTs (`auth.uid()` is null), RLS is bypassed via `SUPABASE_SERVICE_KEY`. Unused tables/RPCs: `profiles`, `alerts`, `alert_events`, `scheduled_reports`, `custom_dashboards`, and all 11 `get_*` RPCs have zero code callers.

---

## 6. Authentication & Tracking Flows

### 6.1 Authentication & Cross-Subdomain SSO Flow

```mermaid
sequenceDiagram
    participant Browser as "Browser (V1 / V2)"
    participant API as "Express API (backend)"
    participant DB as "Supabase (public.users / user_sessions)"

    Browser->>API: "POST /api/v1/auth/login (X-Requested-With)"
    API->>DB: "Verify credentials + insert user_sessions (jti)"
    API-->>Browser: "Set-Cookie: token=JWT (HttpOnly, SameSite=None, Secure, COOKIE_DOMAIN)"
    Browser->>API: "GET /api/v1/auth/session (credentials: include)"
    API->>DB: "Verify JWT purpose='session' & jti active"
    API-->>Browser: "200 User + normalized_plan + entitlements"
```

- Frontend `localStorage['webpulse:session']` (`SESSION_FLAG`) and `sessionStorage['webpulse:logged_out_at']` (`LOGOUT_GUARD_KEY`) act purely as client-side UI/logout hints; credentials remain HttpOnly cookies (or optional Bearer token).
- Non-GET `/api/v1/*` routes using cookies require `X-Requested-With: XMLHttpRequest` (`csrf.js`).
- Google OAuth uses `@react-oauth/google` -> `GoogleCallback` -> `POST /api/v1/auth/google-login` (`google-auth-library`).

### 6.2 Tracking Ingestion Flow

```mermaid
flowchart LR
    Site["Tracked Site"] -->|"GET /api/track/script.js or /api/v1/track/script.js"| SDK["Inline JS Generator (visitor.controller.js)"]
    Site -->|"POST /api/v1/track/events (fetch keepalive / sendBeacon)"| CORS["trackingCors + express.text"]
    CORS --> Ctrl["visitorController (isBot, Origin check, quota, geo, UA)"]
    Ctrl -->|"Service Role"| PG["Supabase (visitors, sessions, page_views, events, usages)"]
    Ctrl -->|"visitor_update"| WS["Socket.IO (project_id room)"]
```

- **Script delivery:** `visitor.controller.js:1324-1437` dynamically templates `getTrackerScript` using `x-forwarded-proto`/`x-forwarded-host`/`host` -> `${apiBaseUrl}/track/events`. Supports `window.tracker('init'|'track')`, `window.tracker.q`, and `data-site="auto"`.
- **Transport:** `fetch(..., { keepalive: true })` with `navigator.sendBeacon(..., Blob application/json)` fallback; server also parses `text/plain` JSON via `express.text` on `/api/track` and `/api/v1/track`.
- **Origin enforcement (`origin.service.js` + `trackingCors.js`):**
  - `0` registered origins in `project_origins`: `trackingCors` reflects `Origin`; `validateIngestionOrigin` permits `wpk_*` or enters unverified grace mode (`X-WebPulse-Origin-Warning: unverified-fallback`) unless `STRICT_ORIGIN_VERIFICATION=true` (`403 ORIGIN_VERIFICATION_REQUIRED`).
  - `>0` origins: requires exact `<scheme>://<hostname>[:port]` match with `status === 'verified'` (blocks `pending` / `blocked` / unregistered with `403`, logs security notification).
- **Enrichment:** `ipwho.is` (cached 24h) + offline `geoip-lite` fallback + `ua-parser-js` + SHA-256 hit hash + `consume_monthly_event_quota` RPC + in-memory `consumeIngestionToken`.

---

## 7. Deployment Mapping & CI/CD

### 7.1 Current Production & Preview Targets

| Component | Source Directory | Vercel Project / Host | Domain | CI/Deploy Workflows |
| --- | --- | --- | --- | --- |
| Marketing | `apps/marketing` | Vercel `web-pulse-analytics-marketting` | `https://webpulseanalytics.tech` (`www`) | `ci.yml`, `deploy-marketing.yml`, `release.yml`, `security.yml` |
| Stable V1 | `apps/v1` | Vercel `web-pulse-analytics` | `https://app.webpulseanalytics.tech` | `ci.yml`, `deploy-v1.yml`, `release.yml`, `security.yml` |
| Beta V2 | `apps/v2` | Vercel `web-pulse-analytics-beta` | `https://beta.webpulseanalytics.tech` | `ci.yml`, `deploy-v2.yml`, `release.yml`, `security.yml` |
| Backend API | `backend` | Persistent Node 22 host (legacy Vercel `web-pulse-analytics-backend` unsuitable) | `https://api.webpulseanalytics.tech` | `ci.yml`, `deploy-backend.yml`, `security.yml` |

### 7.2 CI/CD & Vercel Coupling Observations

- `deploy-marketing.yml`, `deploy-v1.yml`, and `deploy-v2.yml` deploy via `vercel deploy --prebuilt` from `apps/<app>` and run `ln -s . apps/<app>` so Vercel project **Root Directory** settings (`apps/marketing`, `apps/v1`, `apps/v2`) resolve `.vercel/output`.
- `backend/vercel.json` still exists (legacy `@vercel/node` serverless config) despite `.github/workflows/deploy-backend.yml` and `docs/deployment.md` explicitly forbidding serverless deployment.
- `.github/workflows/deploy-*.yml` catch missing Vercel credentials or failed `vercel deploy` calls with `status=pending_configuration` and `exit 0`; `.github/workflows/ci.yml` skips missing `apps/*/package.json` cleanly without failing; `.github/workflows/dependency-review.yml` sets `continue-on-error: true`.
- `.github/CODEOWNERS` references `/backend/src/middleware/` and `/backend/src/middleware/trackingCors.js` (singular), which do not match `/backend/src/middlewares/` (plural).
- `.github/ISSUE_TEMPLATE/feature_request.yml` applies label `feature` and `.github/workflows/stale.yml` references `roadmap`, `v1-stabilization`, `v2-ui`, `pinned`, `work-in-progress` — none exist in `.github/labels.yml`.

---

## 8. Environment Variable Inventory (Names Only)

| Scope | Referenced in Code (`src/` / `vite.config.js`) | Present in `.env.example` / `.env.local.example` | Drift Notes |
| --- | --- | --- | --- |
| **Root `.env.example`** | N/A | `PORT`, `NODE_ENV`, `FRONTEND_URL`, `FRONTEND_URLS`, `BACKEND_URL`, `COOKIE_DOMAIN`, `JWT_SECRET`, `CSRF_SECRET`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SUPPORT_EMAIL`, `PRIVACY_EMAIL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `TELEGRAM_BOT_TOKEN`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER` | Root `.env.example` is a backend-only copy; omits all `VITE_*` vars |
| **Backend (`backend/`)** | `NODE_ENV`, `PORT`, `FRONTEND_URL`, `FRONTEND_URLS`, `V1_FRONTEND_URL`, `V2_FRONTEND_URL`, `MARKETING_FRONTEND_URL`, `COOKIE_DOMAIN`, `JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SUPPORT_EMAIL`, `PRIVACY_EMAIL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `TELEGRAM_BOT_TOKEN`, `STRICT_ORIGIN_VERIFICATION`, `REQUIRE_API_KEY_FOR_ANALYTICS` | Same list as Root `.env.example` | **6 unused in code:** `BACKEND_URL`, `CSRF_SECRET`, `SUPABASE_ANON_KEY`, `TWILIO_*`. **5 in code missing from `.env.example`:** `V1_FRONTEND_URL`, `V2_FRONTEND_URL`, `MARKETING_FRONTEND_URL`, `STRICT_ORIGIN_VERIFICATION`, `REQUIRE_API_KEY_FOR_ANALYTICS` |
| **Frontends (`apps/*`)** | `VITE_API_URL`, `VITE_SOCKET_URL`, `VITE_ENABLE_SOCKET`, `VITE_MARKETING_URL`, `VITE_V1_APP_URL`, `VITE_V2_APP_URL`, `VITE_APP_URL`, `VITE_GOOGLE_CLIENT_ID`, `VITE_RAZORPAY_KEY_ID` (V1 only), `BACKEND_URL` (`vite.config.js` dev proxy) | `.env.example`: above `VITE_*` plus `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. `.env.local.example`: `VITE_API_URL` | `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` are **unused in all 3 frontends** |

---

## 9. Existing Test Coverage & Static Verification

| Suite / Check | Runner / Tool | Files Covered | Current Local Status |
| --- | --- | --- | --- |
| `node scripts/check-syntax.mjs backend/src` | Node `--check` | 74 `.js` files in `backend/src` | **Passes** locally |
| `node scripts/check-migrations.mjs` | Node static check | 12 `.sql` files in `supabase/migrations` | **Passes** locally (filename, duplicates, non-empty, 2 forbidden patterns only) |
| `npm --prefix backend test` | `node --test` | `backend/test/{health,security}.test.js` | Fails locally only because `backend/node_modules` is not installed (`ERR_MODULE_NOT_FOUND`) |
| `npm --prefix apps/v1 test` | Vitest `5.1.1` | `apps/v1/test/{auth,smoke}.test.js` | Unit/smoke guards only; requires `npm ci` |
| `npm --prefix apps/v2 test` | Vitest `5.1.1` | `apps/v2/test/{auth,smoke}.test.js` | Unit/smoke guards only; requires `npm ci` |
| `apps/marketing` tests | None | None | No `test` script or `vitest` configured |
| ESLint (`npm run lint:all`) | ESLint `9.39.1` | `**/*.{js,jsx}` only | Skips `.ts`/`.tsx` files; requires `npm ci` |

---

## 10. Identified Architectural Problems, Risks & Breaking Changes

### 10.1 Security & Correctness Bugs (Observed in Current Code)

1. **Tracker JS template injection & header trust (`backend/src/controllers/visitor.controller.js:1324-1437`):** `req.params.trackingId` is interpolated raw into JS string literals inside `getTrackerScript` without escaping or strict token validation, and `x-forwarded-host`/`host` headers are trusted without an allowlist to build `apiBaseUrl`.
2. **PostgREST filter injection (`visitor.controller.js` `trackEvent`):** Raw `apiKey` is interpolated into `.or(\`tracking_id.eq.${apiKey}...\`)` without rejecting `,`/`.`/`(` characters.
3. **IP spoofing (`backend/src/utils/ip.js` `getClientIp`):** Blindly takes `x-forwarded-for.split(',')[0]`, allowing upstream client header spoofing ahead of a single reverse proxy.
4. **SSRF DNS rebinding (`webhook.service.js`):** Validates IP literals on webhook registration rather than resolved IPs at delivery time.
5. **In-memory rate limits & quotas (`rateLimiter.js`):** `apiPlanLimiter`, `consumeIngestionToken`, and `express-rate-limit` use process-local `Map`/memory stores (lost on restart, not shared across instances).
6. **Backend controller bugs:**
   - `project.controller.js:50,80`: reads `planLimits.originsPerProject` (undefined in `plans.js`) and passes `originInput` instead of `rawOrigin` (swallowed by `.catch(() => {})`).
   - `project.controller.js:533`: `regenerateShareToken` invokes `shareService.createSharedReport` with `{ projectId, userId, ... }` instead of `{ project, user, body }`.
   - `linked-accounts.controller.js:39`: compares normalized plans against legacy `PLAN_LEVELS = { free: 0, basic: 1, pro: 2, business: 3 }`, rejecting `max`/`enterprise` with `403`.
   - `payment.controller.js`: `downgradePlan` accepts `'free'` but not `'nano'`; `emailReceipt` does not call `doc.end()` and does not null-check `razorpay`.
   - `visitorSocket.js`: `join_project` verifies `projects.user_id === socket.user.id` only, blocking invited `project_members`.
   - `analytics.controller.js:187,522`: selects `utm_*` columns from `visitors` even though commit `2173f16` moved UTM tracking off `visitors` onto `sessions`.
   - Legacy `"OBS Tracker"` branding remains in `email.service.js`, `receipt.service.js`, `telegram.service.js`, and Cloudinary folder `obs-tracker/avatars` (`user.controller.js`).
   - Inconsistent auth/middleware error payloads (`{ error }` vs `{ success: false, error, code }`).
7. **Frontend bugs:** V1 `Projects.jsx:27` polls `/analytics/overview` every `1000ms`; V2/Marketing `utils/api.js:51` fall back to port `5000` for sockets; V2 `vite.config.js` lacks `/socket.io` proxy; V2 `Layout.jsx` passes `socketRef.current` directly to `<Outlet>`; V2 `Header.jsx:138` falls back to `http://localhost:5174/docs`; V1 `Dashboard.jsx:869,874` prints `https://cdn.webpulseanalytics.tech/tracker.js` whereas V2/Marketing print `https://api.webpulseanalytics.tech/api/v1/track/script.js`.

### 10.2 Plan & Documentation Contradictions

- **Max & Lite limits drift across 4 sources:**
  - `backend/src/config/plans.js` & `docs/max-plan.md` define Max = `2M` events, `25` projects, `50` origins, `25` seats, `5s` refresh, `500` shared reports.
  - `README.md`, `AGENT.md`, and `docs/nano-plan.md` describe Max = `5M` events, `50` projects, `25` origins, `10` seats, `1s` refresh.
  - `apps/v1/src/data/plans.js` vs `apps/v1/src/pages/Billing.jsx` `comparisonGroups` vs `apps/marketing/src/data/plans.js` vs `apps/v2/src/pages/Billing.jsx` also disagree on Max/Lite numbers; `docs/nano-plan.md` vs `docs/lite-plan.md` disagree on Lite refresh (`15s` vs `30s`), origins (`3` vs `10`), seats (`1` vs `3`), and shared reports (`5` vs `10`).
- **Doc staleness:** Docs conflict on backend port (`3000` vs `5000`), branch topology (`v1`/`v2`/`beta`/`chore/monorepo-restructure` vs actual `main`/`development`), migration count (`7` in `docs/database-schema.md`/`deployment.md` vs `8` in `README.md` vs `12` in `supabase/migrations/`), and V2 direct Supabase access (`REDESIGN-HANDOFF.md` vs backend-only `dataService.js`).

### 10.3 Migration Risks & Potential Breaking Changes

1. **Vercel Root Directory breakage:** Moving `apps/*` to `packages/*` and importing workspace `shared/*` modules will break Vercel builds/deploys (`web-pulse-analytics`, `web-pulse-analytics-beta`, `web-pulse-analytics-marketting`) unless Vercel Root Directory settings, `installCommand`, and `.github/workflows/deploy-*.yml` prebuilt logic are updated together.
2. **Tracker URL & SDK extraction breakage:** Existing customer embeds target `/api/track/script.js`, `/api/track/:id/script.js`, `/api/v1/track/script.js`, and potentially `cdn.webpulseanalytics.tech/tracker.js`. Extracting `packages/tracker` must preserve all existing API route paths, `window.tracker` queue semantics, `data-site="auto"`, and `text/plain` `sendBeacon` compatibility.
3. **Production Supabase collision:** Altering existing migration timestamps (`20261001*`–`20261130*`) or blindly applying `development_full_schema.sql` / `20261124` will break `brjltpxgthgjiaufycvc` (`schema_migrations` already has `20261001*`–`20261011*`, `projects.is_pinned` already exists, and `plans`/`usages` differ from `development_full_schema.sql`).
4. **Lockfile & workspace resolution changes:** Switching from per-app lockfiles to root npm workspaces changes hoisting and `npm ci` paths in CI (`ci.yml`, `security.yml`, `release.yml`, `deploy-*.yml`, `dependabot.yml`).
5. **Local `main` sync hazard:** Local `main` (`d8eb0de`) is 80 commits behind `origin/main` (`2263b71`); release operations must not branch from stale local `main`.
