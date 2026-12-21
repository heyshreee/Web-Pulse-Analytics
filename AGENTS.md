# AGENTS.md — WebPulse Analytics Engineering & Agent Guidelines

Concise repository instructions for contributors and coding agents working in `heyshreee/Web-Pulse-Analytics`.

---

## 1. Project Architecture & Workspace Boundaries

WebPulse Analytics is an npm workspaces monorepo (`packages/*`, `shared/*`) on **Node.js `>=20.0.0`** (**Node 22 LTS** in CI) and **npm `>=10.0.0`**, pinned to `VERSION` (`1.0.0`).

| Workspace | Path | Package Name | Dev Port | Production Domain | Role |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **Stable V1 Dashboard** | `packages/web-v1` | `webpulse-v1` | `5173` | `app.webpulseanalytics.tech` | Default production customer console (React 19 + Vite 7 + Razorpay billing) |
| **Beta V2 Observatory** | `packages/web-v2` | `webpulse-v2` | `5175` | `beta.webpulseanalytics.tech` | Opt-in Beta dashboard (Pro/Max/Enterprise via `v2_beta` surface gate) |
| **Marketing Site** | `packages/marketing` | `webpulse-marketing` | `5174` | `webpulseanalytics.tech` | Public website, pricing, docs, and portal redirects |
| **Backend API** | `packages/server` | `@webpulse/server` | `3000` | `api.webpulseanalytics.tech` | Express 5 + Socket.IO with persistent Node and Vercel Functions entry points |
| **Tracker SDK** | `packages/tracker` | `@webpulse/tracker` | — | `cdn.webpulseanalytics.tech/tracker.js` | Zero-dependency browser collector & XSS-safe server script renderer |
| **Shared Types** | `shared/types` | `@webpulse/types` | — | — | TypeScript/JSDoc `Database` types across 30 `public.*` tables & 16 RPCs |
| **Shared Constants** | `shared/constants` | `@webpulse/constants` | — | — | Canonical 5-tier `PLANS`, `CANONICAL_DOMAINS`, `TRACKING_ROUTES`, regexes |
| **Shared Utilities** | `shared/utilities` | `@webpulse/utilities` | — | — | Pure URL, origin, API key, and tracking snippet helpers |

### Non-Negotiable Boundaries

- **Preserve V1 vs V2 isolation:** Never merge `packages/web-v1` and `packages/web-v2` source into each other. Keep separate themes, routes, and Vercel projects. Share only pure types/constants/utilities via `shared/*`.
- **Keep `@webpulse/tracker` dependency-free:** `packages/tracker/package.json` must have zero runtime dependencies; browser sources under `packages/tracker/src/browser/` must never import React, Supabase, Socket.IO, or Node built-ins (enforced by `scripts/verify-workspace.js`).
- **Keep frontends decoupled from Supabase credentials:** `packages/{web-v1,web-v2,marketing}` talk exclusively to `@webpulse/server` via REST and Socket.IO; never introduce `SUPABASE_SERVICE_KEY` or direct browser DB queries.
- **Database migrations:** Schema changes live exclusively in timestamped, forward-only files under `supabase/migrations/` (`YYYYMMDDHHMMSS_snake_case.sql`). Never modify applied historical migrations (`20261001*`–`20261130*`). CI and releases never execute migrations against live Supabase.

See [docs/architecture/overview.md](docs/architecture/overview.md) and [docs/database/migrations.md](docs/database/migrations.md).

---

## 2. Design System & UI Discipline

Follow [DESIGN.md](DESIGN.md) (**v0 Playground Studio**) for dashboard surfaces and **Editorial Noir** (`#050505` / `#0a0a0a`) for marketing/auth shells:

- **Visual identity:** Stark dark/noir monochrome palette (`#000000` canvas, `#0a0a0a` panels, `#222222` `1px` architectural hairlines, `#ededed` primary ink, `#ffffff` primary CTAs) with paired high-contrast light mode tokens (`--wp-*`). Reserve `#10b981` exclusively for functional live status indicators.
- **Compact dashboard hierarchy:** Respect the `100dvh` studio shell (`224px` rail, `46px` top bar), hairline-divided 4-column KPI strips (`.wp-panel` + `divide-x`), and `Geist Mono` + `tabular-nums` alignment on all counters, quotas, and timestamps.
- **Accessible contrast & responsiveness:** Preserve visible `--wp-focus-ring` keyboard focus indicators, semantic headings/landmarks, and the `768px` single-column mobile collapse.
- **Explicitly forbidden:**
  - Generic AI, violet/purple, or neon gradients and decorative colored box-shadows.
  - Excessive status pills, floating badge clutter, or decorative emojis in UI controls/copy.
  - Fake stats, synthetic fallback metrics, or fabricated testimonials/counters (render honest zeroes, `—`, `<0.1%`, or the `.wp-studio-canvas` `"Ready to stream"` empty state).
  - Cursor-following effects, bounce physics, entrance delays, or unnecessary animations (use `--wp-ease-standard: cubic-bezier(0.2, 0, 0, 1)` at `120ms`/`160ms`).
  - Unrequested redesigns or visual churn outside the requested task scope.

---

## 3. Backend Conventions (`packages/server`)

- **Boundary validation:** Cap request payloads (`express.json({ limit: '100kb' })`, `express.text({ type: 'text/plain', limit: '100kb' })` on `/api/track` and `/api/v1/track`). Validate tracking IDs and API keys (`isValidTrackingId`, `isSafeApiKey`), webhook URLs (`validateWebhookUrl`, `assertSafeWebhookTarget` with delivery-time DNS lookup and `redirect: 'manual'`), and request types before controller logic or database queries.
- **Centralized error handling:** Wrap async route handlers in `asyncHandler` (`src/utils/asyncHandler.js`), throw `AppError` (`src/errors/AppError.js`), and route all errors through `notFound` and `errorHandler` (`src/middlewares/errorHandler.js`) registered last in `src/app.js`. Mask `>= 500` error details in production (`NODE_ENV === 'production'`).
- **API & SDK contract preservation:** Keep both `/api/v1/track/*` and legacy `/api/track/*` paths, `window.tracker` / `window.tracker.q` semantics, `data-site="auto"`, `text/plain` `sendBeacon` parsing, and compatibility aliases (such as `POST/DELETE /api/v1/projects/:id/share-token`) backwards-compatible.
- **Authentication & authorization:**
  - Validate session JWTs via `resolveSession` (`src/middlewares/auth.js`: `purpose === 'session'` + `user_sessions` revocation check).
  - Enforce `X-Requested-With` CSRF (`src/middlewares/csrf.js`) on non-GET cookie-authenticated `/api/v1/*` routes (exempting `Authorization` header and public tracking routes).
  - Enforce project access via `resolveAuthorizedProject` (`src/utils/projectAuth.js`) and Socket.IO `join_project` ownership/`project_members` checks (`src/socket/visitorSocket.js`).
  - Enforce plan limits and surface access via `requireFeature` / `requireSurfaceAccess` (`src/middlewares/entitlements.js`) backed by `@webpulse/constants`.
- **Parameterized Supabase queries:** Use `@supabase/supabase-js` query builders cleanly and validate inputs with `isSafeApiKey` / `isUuid` / `isValidTrackingId` before any `.or()` filter expression.
- **Rate limiting:** Protect credential, verification, authenticated API, and public tracking endpoints with `authLimiter`, `credentialLimiter`, `verificationLimiter`, `limiter`, `apiPlanLimiter`, and `consumeIngestionToken` (`src/middlewares/rateLimiter.js`).
- **No sensitive logs:** Never log `JWT_SECRET`, `SUPABASE_SERVICE_KEY`, raw passwords, OTPs, integration `bot_token`s, full request bodies, or unredacted tracking/payment secrets. Pass audit metadata through `sanitizeAuditMetadata` (`src/services/audit.service.js`).
- **Consistent JSON error shapes:** Return structured JSON errors matching `ApiResponse.fail` (`{ success: false, error, code?, details? }`); do not introduce inconsistent ad-hoc error shapes in new endpoints or middleware.

---

## 4. Supabase & Database Conventions (`supabase/`)

- **Migrations for every schema change:** Add a new forward-only migration in `supabase/migrations/` (`YYYYMMDDHHMMSS_description.sql`) and update `supabase/development_full_schema.sql` if bootstrapping fresh local DBs. Never edit already-applied migrations.
- **RLS is mandatory:** Enable Row Level Security and define explicit policies in the same migration for every table holding user, project, billing, or telemetry data (see [docs/database/rls-policies.md](docs/database/rls-policies.md)).
- **Never expose `SUPABASE_SERVICE_KEY`:** Keep it strictly inside `@webpulse/server` runtime configuration. Never prefix it with `VITE_` or import `@supabase/supabase-js` with service privileges in frontend packages.
- **Explicit column selection:** Always select explicit non-secret columns on `public.users`, `api_keys`, `webhooks`, and `user_sessions` (never expose `password_hash`, `otp_code`, `reset_token`, `key_hash`, `secret_hash`, or `telegram_bot_token`).
- **Never disable RLS to mask bugs:** Fix server authorization, policy definitions, or explicit columns rather than loosening or disabling RLS.
- **Never run `supabase/seed.sql` or `supabase db reset` against production** (`brjltpxgthgjiaufycvc`).

---

## 5. Testing, Verification & Git Conventions

- **Real tests only:** Write meaningful assertions covering behavior, edge cases, and security boundaries (`node --test` in `packages/server`, `packages/tracker`, `shared/*`; `vitest run` in `packages/web-v1`, `packages/web-v2`, `packages/marketing`). Never mock away validation or skip assertions to force green checks.
- **Pre-PR verification gates:**
  ```bash
  node scripts/verify-workspace.js
  node scripts/check-env.js --mode=example
  npm run check:syntax
  npm run check:migrations
  npm --workspace=@webpulse/tracker run build
  ```
  Run workspace `lint`, `typecheck`, `test`, and `build` across all modified workspaces (execute heavy Vite builds and `node --test` suites sequentially on memory-constrained hosts; set `NODE_ENV=test` with safe dummy env vars for `@webpulse/server`).
- **Git & PR rules:**
  - Use [Conventional Commits](https://www.conventionalcommits.org/): `feat(<scope>): ...`, `fix(<scope>): ...`, `docs(<scope>): ...`, `security(<scope>): ...`, `refactor(<scope>): ...`, `test(<scope>): ...`, `chore(<scope>): ...`.
  - Branch from `development` and target PRs to `development`. Never push or commit directly to `main`, and never force-push or rewrite shared history.
  - Never commit `.env*` secrets (`.env.example` templates only), `node_modules/`, `dist/`, `.vercel/`, or test logs.
  - Never disable CI checks or add `|| true` / `continue-on-error: true` to bypass failures.

## 6. Production operations and release holds

| Vercel project | Root directory | Production hosts under `webpulseanalytics.tech` |
| --- | --- | --- |
| `webpulse-api` | `packages/server` | `api` |
| `webpulse-site` | `packages/marketing` | Apex, `www`, `cdn`, `docs`, `www.docs` |
| `webpulse-v1` | `packages/web-v1` | `app` |
| `webpulse-beta` | `packages/web-v2` | `beta` |

- Preserve both API runtimes. Vercel uses `api/index.js` with `WP_RUNTIME=vercel-functions`. Keep listener startup and retention timers out of Functions. Verify scheduled cleanup separately without triggering it during audits.
- Keep GitHub and Vercel deployment holds active. Retain all four legacy projects. Leave GitHub rulesets under the owner's control. Keep production billing disabled and use Razorpay test keys only in isolated environments.
- Use only `brjltpxgthgjiaufycvc` for hosted Supabase access. Keep production audits read-only. Preserve usage and sessions. Use local fixtures for ingestion, password changes, payment and other write tests.
- Obtain explicit approval before pushing, merging or deploying. For approved releases, open a PR from `development` to `main`. Verify CI, security and CodeQL on the exact revision. Check deployment IDs and aliases before and after release operations.

## 7. API performance and production audit

- Treat the observed 11.3-second health response as a symptom. Confirm cold starts using runtime logs. Record sample counts, region, cold and warm timings, p50 and p95. Separate DNS, connection and TLS time from server processing. Compare equivalent samples before and after changes.
- Profile module initialization, middleware, Supabase, Upstash Redis and external requests. Preserve authentication, rate limits, readiness checks and Socket.IO behavior.
- Run `node scripts/health-check.js --url=https://api.webpulseanalytics.tech --timeout=20000`. Verify CDN `/tracker.js` returns JavaScript, check WebSocket connectivity and inspect runtime errors.
- Check DNS, TLS, redirects, headers, environment variable names, production aliases and previous ready deployments. Inspect marketing links, dashboard routes, project loading, CSS, logos and browser errors on desktop and mobile. Use existing authorized sessions for read-only checks.
- Report measured results, failures and untested flows separately. Never include credentials, cookies or customer data in reports.
