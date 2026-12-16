# Changelog

All notable changes to WebPulse Analytics are documented here. This project follows [Semantic Versioning](https://semver.org/).

The format is inspired by [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

### Added
- **Monorepo npm Workspaces (`packages/*` & `shared/*`):** Consolidated repository into 8 npm workspaces anchored at root `VERSION` (`1.0.0`), `.npmrc`, and unified `package-lock.json` (`packages/web-v1`, `packages/web-v2`, `packages/marketing`, `packages/server`, `packages/tracker`, `shared/types`, `shared/constants`, `shared/utilities`).
- **Standalone Tracker Package (`@webpulse/tracker`):** Extracted cookie-free browser SDK (`dist/tracker.js`, `dist/tracker.min.js`, `dist/index.mjs`, `dist/index.d.ts`) and XSS-safe `renderTrackerScript` / `validateTrackingId` helpers with 18 unit tests.
- **Shared Packages (`shared/*`):** Added `@webpulse/types` (30 tables & 16 RPCs), `@webpulse/constants` (canonical 5-tier `PLANS` matrix, domains, routes, validation regexes), and `@webpulse/utilities` (URL, origin, API key, and tracking snippet generators).
- **Database Tooling (`supabase/`):** Added `supabase/config.toml` (PostgreSQL 17), local-only `supabase/seed.sql`, reconciled `supabase/development_full_schema.sql`, and additive migration `20261210000001_reconcile_schema_and_pinning.sql` (preserving all 12 historical migrations unchanged).
- **Docker & Automation Scripts:** Added root `docker-compose.yml` (`server`, `cdn`, and `full` profiles), multi-stage non-root `packages/server/Dockerfile` (`node:22-alpine`, `USER node`), `scripts/verify-workspace.js`, `scripts/check-env.js`, and `scripts/health-check.js`.
- **Health Endpoints & Typechecking:** Added `GET /health` and `GET /api/v1/health` JSON endpoints in `@webpulse/server`; added `typecheck` scripts across all 8 workspaces and smoke tests in `packages/marketing`.
- **Structured Documentation & Governance:** Replaced legacy `AGENT.md` with concise `AGENTS.md`, reorganized `docs/` into `architecture/`, `development/`, `deployment/`, `database/`, `tracking/`, `security/`, and `archive/`, and added `docs/deployment/vercel.md`, `docs/security/security-audit.md`, `docs/architecture/rollback.md`, and `docs/architecture/plans.md`.

### Changed
- Migrated `apps/v1`, `apps/v2`, `apps/marketing`, and `backend/` into `packages/web-v1`, `packages/web-v2`, `packages/marketing`, and `packages/server` while preserving `webpulse-v1`, `webpulse-v2`, and `webpulse-marketing` package names and V1/V2 isolation.
- Reconciled 5-tier plan limits across `@webpulse/constants`, `@webpulse/server`, `packages/web-v1`, `packages/marketing`, and documentation; aligned `vite@^7.3.7` and pruned 22 unused frontend dependencies + undeclared `node-fetch`.
- Updated GitHub Actions (`ci.yml`, `security.yml`, `release.yml`, `deploy-*.yml`) for root workspace installs and Build Output API v3 `--prebuilt` Vercel deployments without `ln -s` or silent failure masking; updated `.github/labels.yml` with Phase 7.5 taxonomy.
- Updated `packages/web-v2` `/socket.io` Vite proxy, default server port (`3000`), React Outlet socket state, and V1 `Projects.jsx` polling interval (`30s`).

### Fixed
- **Tracker & API Hardening (`packages/server`):** Hardened `getTrackerScript` against XSS/untrusted `Host` injection (`INVALID_TRACKING_ID` / `INVALID_HOST`), validated tracking IDs/API keys before PostgREST `.or()` filters, fixed `getClientIp` to honor `req.ip` (`trust proxy: 1`), added delivery-time DNS SSRF validation (`assertSafeWebhookTarget`, `redirect: 'manual'`) for webhooks, and enabled `project_members` authorization in `visitorSocket.js`.
- **Controller & Branding Fixes:** Fixed `project.controller.js` origin limit lookup and `regenerateShareToken` payload, `linked-accounts.controller.js` plan level mapping, `payment.controller.js` `nano` downgrade and null `razorpay` guard, `analytics.controller.js` `sessions` UTM correlation, and replaced legacy `"OBS Tracker"` strings in email/receipt/telegram services.

### Removed
- Removed legacy `AGENT.md`, duplicate `public/` brand folder, redundant `Pixel Pulse W Logo.png` copies, empty `test-prebuilt/`, unsuitable `backend/vercel.json`, corrupted `backend/supabase_types.ts`, per-package `package-lock.json` files, and unused `VITE_SUPABASE_*` variables from frontend templates.

## [1.0.0] — 2026-11-22

### Added
- Repository governance: CI (lint/build/backend syntax checks), CodeQL, dependency
  review, secret scanning (gitleaks), release automation, and stale issue handling.
- Community files: CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, SUPPORT.md,
  ISSUE/PULL_REQUEST templates, CODEOWNERS, dependabot, FUNDING.
- Repository docs under `docs/` (getting started, architecture, API reference,
  tracking guide, database schema, deployment, security, troubleshooting, roadmap).
- Root `.env.example`, `.editorconfig`, `LICENSE` (MIT), and updated README.
- Monorepo layout with independent applications: `apps/marketing`, `apps/v1` (Stable production default), `apps/v2` (Beta preview), and `backend/`.

### Changed
- Consolidated theme switch with View Transitions API (click-position circular reveal).
- Collapsed sidebar now animates (opacity + max-width + gap) instead of toggling `display:none`.
- Charts: tooltip repositioned to recharts' natural position; active dots/crosshair added.
- Analytics pages null-safe (show `—` instead of `NaN`/`null`), pass `loading` to KPI grid.
- Geography: new Visitor Network globe with country centroids; backend-only analytics.
- Notification loading stabilized with `useCallback`.

### Fixed
- Popover dropdowns anchor via ref (handles `display:contents` wrappers).
- Sidebar project switch alignment and smooth collapse/expand.
- Theme toggle origin set correctly from click coordinates.

### Security
- Hardened security posture documentation and private vulnerability reporting path.
- Added RLS policy documentation and clarified that migrations are never auto-deployed.

## [0.0.0] — 2026-01-17

### Added
- Initial import of the Web Pulse Analytics monorepo (frontend + backend + supabase).
- See commit history prior to the "Unreleased" section above for earlier work.
