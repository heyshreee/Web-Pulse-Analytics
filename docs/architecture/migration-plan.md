# WebPulse Analytics — Phase 2 Monorepo Migration Plan

**Anchor / Rollback Baseline:** `0bb24059221a9c13ee9d6775fc2ceacc5b1305cf` (`0bb2405` on `development`)  
**Target State:** Workspace-managed monorepo under `packages/`, `shared/`, `supabase/`, `docs/`, and `scripts/` without breaking V1/V2 isolation, existing tracking embeds, Vercel deployments, or production Supabase (`brjltpxgthgjiaufycvc`).

---

## 1. Target Monorepo Architecture & Principles

```text
web-pulse/
├── packages/
│   ├── web-v1/            # Stable V1 dashboard (package: webpulse-v1, port 5173)
│   ├── web-v2/            # Beta V2 dashboard (package: webpulse-v2, port 5175)
│   ├── marketing/         # Public site & docs (package: webpulse-marketing, port 5174)
│   ├── server/            # Express 5 + Socket.IO API (package: @webpulse/server, port 3000/5000)
│   └── tracker/           # Standalone browser SDK source & bundle (@webpulse/tracker)
├── shared/
│   ├── types/             # Shared TypeScript/JSDoc types & Supabase types (@webpulse/types)
│   ├── constants/         # Canonical plans, limits, origins, API routes (@webpulse/constants)
│   └── utilities/         # Shared pure helpers: cn, canonical URLs, snippets (@webpulse/utilities)
├── supabase/
│   ├── config.toml        # Local Supabase CLI config (Postgres 17, extensions schema)
│   ├── seed.sql           # Idempotent dev/staging seed only (never run against prod)
│   ├── development_full_schema.sql  # Reconciled/archived or documented baseline
│   └── migrations/        # Forward-only additive SQL migrations (20261001* preserved)
├── docs/
│   ├── architecture/      # current-state.md, migration-plan.md, system-overview.md
│   ├── development/       # getting-started, local-dev, testing, branch-strategy
│   ├── deployment/        # deployment, vercel, github-environments, rollback, branch-protection
│   ├── database/          # schema, migrations, rls-policies
│   ├── tracking/          # sdk-guide, api-reference, origin-verification
│   ├── security/          # security-posture, csp-cors, threat-model
│   └── archive/           # Historical migration-monorepo.md & superpowers plans/specs
├── scripts/               # check-syntax.mjs, check-migrations.mjs, workspace helpers
├── .github/               # Updated workflows, CODEOWNERS, dependabot.yml, labels.yml
├── AGENTS.md              # Concise agent rules (replaces 1,051L AGENT.md)
├── docker-compose.yml     # Local/VPS containerized @webpulse/server (+ optional local tooling)
├── VERSION                # Single source of truth (1.0.0)
├── .npmrc                 # Workspace/install config
├── .env.example           # Clearly documented monorepo root template
└── package.json           # Root npm workspaces manifest
```

### Non-Negotiable Constraints

1. **Preserve V1 vs V2 isolation:** `packages/web-v1` and `packages/web-v2` keep independent UI themes, routing, and deployment targets. Shared extraction is strictly limited to pure contracts/constants/utilities in `shared/` and opt-in components.
2. **Preserve live URLs & tracking contracts:** Existing customer `<script>` tags (`/api/track/script.js`, `/api/track/:id/script.js`, `/api/v1/track/script.js`, `/api/v1/track/events`, `/api/track/:id`, `window.tracker`, `data-site="auto"`, `text/plain` `sendBeacon`) must continue functioning with zero breaking API changes.
3. **Never touch production secrets or live DB during structural migration:** Do not read/commit `.env*` secrets or apply SQL to `brjltpxgthgjiaufycvc` during file moves.

---

## 2. Exact File & Directory Move Plan

### 2.1 Application & Package Moves

| Current Path | Target Path | Package Name | Notes |
| --- | --- | --- | --- |
| `apps/v1/` | `packages/web-v1/` | `webpulse-v1` (preserved) | Keep `vite.config.js` port `5173`; remove unused `public/blog`, `public/docs`, duplicate logos |
| `apps/v2/` | `packages/web-v2/` | `webpulse-v2` (preserved) | Keep `vite.config.js` port `5175`; add `/socket.io` WS proxy; fix `5000`->`3000` & `socketRef` bugs |
| `apps/marketing/` | `packages/marketing/` | `webpulse-marketing` (preserved) | Keep `vite.config.js` port `5174`; prune 15 unused deps; add Vitest smoke tests |
| `backend/` | `packages/server/` | `@webpulse/server` (or `webpulse-server`) | Remove unsuitable `backend/vercel.json`; replace corrupted `supabase_types.ts` via `@webpulse/types` |
| Inline SDK in `backend/src/controllers/visitor.controller.js:1324-1437` | `packages/tracker/` | `@webpulse/tracker` | Extract buildable/minified browser collector (`~1.1 KB`); server imports/serves built asset safely with strict ID validation & configured host allowlist |

*Naming note on server:* `@webpulse/server` aligns with `@webpulse/tracker`, `@webpulse/types`, `@webpulse/constants`, and `@webpulse/utilities`. If a non-scoped name is preferred by Render/Railway start scripts, `webpulse-server` is an acceptable alias; both are private workspace packages.

### 2.2 Shared Packages Extraction (`shared/`)

| Target Workspace | Package Name | Extracted Contents & Deduplication Targets |
| --- | --- | --- |
| `shared/types/` | `@webpulse/types` | Generated Supabase `Database` types (replacing corrupted `backend/supabase_types.ts`), API response/error shapes, project/user/plan/entitlement JSDoc/TS types |
| `shared/constants/` | `@webpulse/constants` | Single authoritative 5-tier plan catalog (`nano`, `lite`, `pro`, `max`, `enterprise` matching `backend/src/config/plans.js`), legacy plan aliases (`free`->`nano`, `basic`->`lite`, `business`->`max`), canonical production domains, API route constants |
| `shared/utilities/` | `@webpulse/utilities` | `cn()` (`lib/utils.ts`), `getCanonicalAppUrl()` / safe return-URL validator (`getSafeReturnUrl`), `snippetGenerator` (standardized on `/api/v1/track/script.js` + configurable host), base `apiRequest` / `getSocketUrl()` / `isSocketEnabled()` factory |

*Shared UI components note:* Exact duplicates between `web-v1` and `web-v2` (`GoogleAuth.jsx`, `ThemeToggle.jsx`, `NetworkGlobe.jsx`, `ScrollToTop.jsx`, `useInView.js`, `useProjectData.js`, `useProjectSocket.js`) can either remain independent inside `web-v1`/`web-v2` initially (zero cross-app coupling risk) or graduate into an optional `shared/ui/` package in a later PR after V1/V2 divergence is audited. Dead duplicates (`ProjectCard.jsx`, `sparkles.tsx`, `UsageBar.jsx` in V2, `marketingNav.js` in V1, `apps/v2/src/lib/supabase/*.js` mocks) should be removed during package cleanup.

### 2.3 Documentation, Root Files & Asset Cleanup

| Current Path | Target Path / Action | Rationale |
| --- | --- | --- |
| `AGENT.md` | Replace with `AGENTS.md` | Distill active repository/engineering rules into concise `AGENTS.md`; strip 940 lines of pasted ChatGPT HTML/CSS/SVG blueprint |
| `docs/*.md` (flat) | Organized into `docs/{architecture,development,deployment,database,tracking,security}/` | Reconcile port `3000` vs `5000`, `12` migrations, `main`/`development` branches, and plan limits |
| `docs/migration-monorepo.md`, `docs/superpowers/*` | Move to `docs/archive/` | Preserve historical Oct/Nov 2026 records without confusing current setup docs |
| `docs/images/README.md` | Keep in `docs/images/` (or `docs/assets/`) | Populate `dashboard-v1.png`, `dashboard-v2.png`, `visitor-globe.png` |
| `assets/brand/` | **Keep** as single canonical brand source | Referenced by `README.md` |
| `public/` (root, 13 files) | **Delete** | 100% SHA-256 duplicate of `assets/brand/`, unreferenced in code |
| `Pixel Pulse W Logo.png` (root + `apps/*/`) | **Delete** duplicates (keep only `assets/brand/Pixel Pulse W Logo.png`) | Eliminates 5+ redundant 737 KB binary copies |
| `apps/{v1,v2}/public/{blog,docs}/`, outdated `robots.txt`/`sitemap.xml` | Prune unused static docs/blog copies; update canonical domains | Removes stale `obs-real-time-tracker.vercel.app` references |
| `VERSION` | **Create** (`1.0.0`) | Single version anchor synced with root `package.json` & `CHANGELOG.md` |
| `docker-compose.yml` | **Create** | Supports `packages/server` local/VPS container runs referenced in `docs/rollback.md` |
| `.npmrc` | **Create** | Standardizes npm workspace & engine behavior |
| `.env.example` (root) | Rewrite as monorepo index / scoped root example | Stop masquerading as `backend/.env.example`; point clearly to `packages/server/.env.example` & frontend `VITE_*` templates |
| `scripts/check-syntax.mjs`, `scripts/check-migrations.mjs` | Keep in `scripts/`, update paths | Default syntax target `packages/server/src` (plus `packages/tracker/src`); strengthen `check-migrations.mjs` |
| `run.sh`, `run.bat` | Update locally (gitignored) | Point paths at `packages/{server,marketing,web-v1,web-v2}` |

### 2.4 Untracked & Gitignored Directories

| Path | Action | Reason |
| --- | --- | --- |
| `test-prebuilt/` | **Delete** | Empty (`0` files) untracked leftover |
| `demo/`, `egm/`, `report/`, `todos/`, `video/`, `brag-output-2026-10-19-114749/`, `docs/qa-evidence/`, `.agents/`, `HANDOFF.md`, `REDESIGN-HANDOFF.md` | **Keep gitignored** (archive/delete locally at owner discretion) | None are needed for builds or CI; keep `.gitignore` rules covering them |

---

## 3. Workspace & Dependency Strategy

### 3.1 Root `package.json` & `.npmrc`

Configure npm workspaces at repository root:

```json
{
  "name": "webpulse-analytics-monorepo",
  "version": "1.0.0",
  "private": true,
  "workspaces": [
    "packages/*",
    "shared/*"
  ],
  "engines": {
    "node": ">=20.0.0",
    "npm": ">=10.0.0"
  }
}
```

- Root scripts transition from `npm --prefix apps/...` to `npm --workspace=<pkg> run <script>`:
  - `dev:marketing` -> `npm --workspace=webpulse-marketing run dev`
  - `dev:v1` -> `npm --workspace=webpulse-v1 run dev`
  - `dev:v2` -> `npm --workspace=webpulse-v2 run dev -- --port 5175`
  - `dev:server` (alias `dev:backend`) -> `npm --workspace=@webpulse/server run dev`
  - `build:tracker` -> `npm --workspace=@webpulse/tracker run build`
  - `build:all` -> `npm run build:tracker && npm --workspace=webpulse-marketing run build && npm --workspace=webpulse-v1 run build && npm --workspace=webpulse-v2 run build`
  - `lint:all`, `test:all`, `check:syntax`, `check:migrations`
- **Lockfile consolidation:** Remove per-package `package-lock.json` files inside `packages/*` once workspaces are wired, and generate a single authoritative root `package-lock.json` via `npm install`. Update `ci.yml` / `security.yml` `cache-dependency-path` to `package-lock.json`.

### 3.2 Dependency Hygiene & Tooling Fixes

1. **Align Vite & React versions:** Pin `vite@^7.3.7` uniformly across `web-v1`, `web-v2`, and `marketing` (eliminating V2's `7.3.6` drift).
2. **Prune unused dependencies:**
   - Remove the 15 unused packages from `packages/marketing/package.json`.
   - Remove unused `@supabase/supabase-js` from `packages/web-v2/package.json`.
   - Remove dead `gsap`, `prop-types`, `react-globe.gl`, `react-is` (and `@tsparticles/*` / `motion` once dead `sparkles.tsx` is removed) from `web-v1` and `web-v2`.
3. **Fix missing backend dependency:** Replace `node-fetch` in `packages/server/src/services/telegram.service.js` with Node 22 native `fetch` (preferred) or declare `node-fetch` explicitly in `packages/server/package.json`.
4. **Add Vitest to `marketing` & `tracker`:** Add minimal smoke tests so `npm run test:all` covers all 5 packages.
5. **TypeScript / ESLint alignment:** Add base `tsconfig.base.json` + per-package `tsconfig.json` (`checkJs: false`, `noEmit: true`) for existing `.ts`/`.tsx` modules (`lib/utils.ts`, `shared/types`), and update `eslint.config.js` to lint `.ts`/`.tsx` via `typescript-eslint` (or convert remaining 2 tiny `.ts`/`.tsx` utilities if staying pure ESM JS in apps).

---

## 4. Vercel Root Directory, GitHub Actions & Deployment Strategy

### 4.1 Critical Vercel Workspace Constraint

Currently, Vercel projects (`web-pulse-analytics`, `web-pulse-analytics-beta`, `web-pulse-analytics-marketting`) point their **Root Directory** at `apps/v1`, `apps/v2`, and `apps/marketing` (confirmed by the `ln -s . apps/<app>` workaround in `.github/workflows/deploy-*.yml`).

Moving to `packages/*` with `shared/*` workspace imports introduces two constraints:
1. `apps/{v1,v2,marketing}` will no longer exist.
2. When a frontend imports `@webpulse/constants` or `@webpulse/utilities` from `shared/*`, a build executed isolated inside `packages/web-v1` without root `node_modules` and `shared/` access will fail module resolution.

### 4.2 Recommended Deployment Configuration

1. **Keep GitHub Actions as the sole deploy trigger** (as already designed in `docs/github-environments.md`, with Vercel automatic Git integration detached).
2. **Build from workspace root in `.github/workflows/deploy-{marketing,v1,v2}.yml`:**
   - Run `npm ci` at repository root (using root `package-lock.json`).
   - Run `npm --workspace=@webpulse/tracker run build` (if shared/imported) and `npm --workspace=<app> run build`.
   - Assemble `.vercel/output/static` from `packages/<app>/dist` plus `.vercel/output/config.json` (preserving `Cross-Origin-Opener-Policy: same-origin-allow-popups` header and SPA fallback!).
   - **Vercel Project Settings update (manual change window):** Update each Vercel project's **Root Directory** from `apps/<name>` to `packages/<target>` (or `.` when deploying `--prebuilt` from root), removing the brittle `ln -s . apps/<name>` symlink hack. If Vercel Git Preview builds are ever re-enabled, set **Root Directory** to `packages/<target>`, enable **"Include source files outside of the Root Directory"**, set **Install Command** to `npm ci --prefix ../..`, and **Build Command** to `npm run build`.
   - **Stop masking deploy failures:** Remove the `exit 0` catch on failed `npx vercel deploy` in `deploy-*.yml` when `VERCEL_TOKEN` and `VERCEL_PROJECT_ID` are set, so real failures surface loudly.
3. **Backend (`web-pulse-analytics-backend`):**
   - Permanently retire/decommission the Vercel serverless project and delete `backend/vercel.json`.
   - Deploy `packages/server` strictly to the persistent Node 22 host (Render/Railway/VPS/Docker) via `deploy-backend.yml` with root workspace install (`npm ci` at repo root) and `npm --workspace=@webpulse/server start` (plus `GET /` or `/health` check).
4. **CI & Repository Metadata Updates:**
   - Update `.github/workflows/{ci,deploy,deploy-*,release,security}.yml` to reference `packages/*` and `shared/*` and fail if expected workspace manifests are missing (remove silent `present == 'false'` skip).
   - Update `.github/dependabot.yml` to target `/` (`npm` root workspaces) and `/` (`github-actions`).
   - Update `.github/CODEOWNERS` (fix `middleware` -> `middlewares` and `backend/` -> `packages/server/`), `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/feature_request.yml` (`feature` -> `enhancement`), and `.github/workflows/stale.yml` / `.github/labels.yml` parity.

---

## 5. Safe Additive Supabase Migration Strategy

Because `brjltpxgthgjiaufycvc` is an active live database with divergent `schema_migrations` (`20261001063232`..`20261011182612`) and already contains `projects.is_pinned` alongside an unapplied backlog (`20261020000001`–`20261130000002`):

1. **Zero live DB mutation during Phase 2 restructuring:** File moves (`apps/*` -> `packages/*`) require **no** SQL changes and must not touch `brjltpxgthgjiaufycvc`.
2. **Preserve historical migration timestamps (`20261001*`–`20261130*`):** Never edit, rename, or squash existing files under `supabase/migrations/`.
3. **Separate `schema_migrations` reconciliation window (staging first):**
   - Before applying `20261020000001`–`20261130000002` to any live environment, test against an isolated Supabase staging/branch project.
   - Reconcile live `schema_migrations` timestamp differences (`20261001063232`..`20261011182612` vs repo `20261001000001`..`20261008000001`) deliberately via `supabase migration repair --status applied` during a reviewed DB maintenance window.
4. **Fix fresh-DB bootstrap (`supabase db reset`) safely without breaking prod:**
   - Author an idempotent pre-baseline or additive schema reconciliation strategy (using `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, and `CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions`) verified on a fresh local Postgres 17 instance (`supabase/config.toml`) rather than relying on stale `development_full_schema.sql`.
   - Add a forward-only additive migration (`YYYYMMDDHHMMSS_reconcile_live_schema.sql`) formalizing `projects.is_pinned boolean DEFAULT false`, `projects.{timezone,notifications,plan}`, `users.{bio,timezone,language,job_title,notification_preferences,linked_accounts,storage_used,storage_limit}`, `page_views.user_id`, `visitors(session_id)` uniqueness (if missing), `audit_logs.metadata`, `activity_logs` columns, `plans.features` text sync, and `20261124` vs `20261128` `plans` column resolution (`IF EXISTS` guards).
5. **Add `supabase/config.toml` & idempotent `supabase/seed.sql`:**
   - Align `config.toml` to PostgreSQL `17` and `extensions` search path.
   - Keep `seed.sql` strictly idempotent (`ON CONFLICT DO NOTHING`) for local/dev resets only (`db push` skips `seed.sql`; document never pasting `seed.sql` into prod SQL Editor).
6. **Regenerate types & harden `scripts/check-migrations.mjs`:**
   - Generate `shared/types/database.ts` (`supabase gen types typescript`) from the reconciled schema to replace corrupted `backend/supabase_types.ts`.
   - Extend `scripts/check-migrations.mjs` to flag destructive `DROP TABLE` / `TRUNCATE` and unguarded `ALTER TABLE ... DROP COLUMN`.

---

## 6. Staged Execution & Verification Plan

First, sync stale local `main` with `origin/main` (`git fetch origin` + fast-forward `main` to `2263b71`) and branch all migration work from `development` (`0bb2405`), e.g. `refactor/monorepo-phase2`.

| Stage | Scope & Actions | Verification Gate Commands |
| --- | --- | --- |
| **Stage 1: Root & Docs Scaffold** | Create `AGENTS.md`, `VERSION`, `.npmrc`, `docker-compose.yml`; organize `docs/`; delete duplicate root `Pixel Pulse W Logo.png`, root `public/`, and empty `test-prebuilt/`; fix `AGENT.md` removal | `git status`, `node scripts/check-migrations.mjs`, `docker compose config` |
| **Stage 2: `shared/` & `@webpulse/tracker`** | Create `shared/{types,constants,utilities}` and `packages/tracker`; extract & harden tracker SDK (strict `trackingId` validation, allowlisted host/origin, `fetch keepalive` + `sendBeacon`, `window.tracker.q` parity) | `npm install` (root workspaces), `npm --workspace=@webpulse/tracker run build`, `npm --workspace=@webpulse/tracker test` |
| **Stage 3: `backend/` -> `packages/server/`** | `git mv backend packages/server`; drop `vercel.json`; consume `@webpulse/tracker` & `@webpulse/{types,constants,utilities}`; fix P0/P1 backend bugs (PostgREST `.or()` validation, `getTrackerScript` XSS, `X-Forwarded-For`, `project.controller.js`, `linked-accounts.controller.js`, `payment.controller.js`, `visitorSocket.js` `project_members`, `"OBS Tracker"` strings) | `node scripts/check-syntax.mjs packages/server/src`, `npm --workspace=@webpulse/server test` |
| **Stage 4: `apps/*` -> `packages/*`** | `git mv apps/v1 packages/web-v1`, `apps/v2 packages/web-v2`, `apps/marketing packages/marketing`; keep `webpulse-{v1,v2,marketing}` names; consume `shared/*`; prune unused deps; fix Vite `7.3.7` parity, V2 `/socket.io` proxy & `localhost:5000` fallback, V1 1s `Projects.jsx` poll, `is_pinned` UI if scoped | `npm run lint:all`, `npm run test:all`, `npm run build:all` |
| **Stage 5: CI/CD, Vercel & Supabase Config** | Update `.github/workflows/*`, `dependabot.yml`, `CODEOWNERS`, `labels.yml`, `supabase/config.toml`, `supabase/seed.sql`, additive reconciliation migration, `scripts/*` | Workflow dry-run (`deploy.yml` `dry_run: true`), `npm audit --omit=dev --audit-level=high`, `supabase db reset` on local/ephemeral Postgres |
| **Stage 6: Preview & Cutover Window** | Update Vercel Root Directories (`packages/web-v1`, `packages/web-v2`, `packages/marketing` or `.` for prebuilt) and persistent backend start command; smoke test previews before promoting to `main` | Verify `/login`, SSO cookies, Socket.IO upgrades, `/api/v1/track/script.js`, `/api/v1/track/events`, `/api/v1/analytics/count`, Razorpay & `is_pinned` |

---

## 7. Rollback Procedures (Anchored to `0bb2405`)

All Phase 2 migration commits start from `development` at **`0bb2405`** (`0bb24059221a9c13ee9d6775fc2ceacc5b1305cf`). Live `origin/main` remains untouched at `2263b71` until Stage 6 cutover.

### 7.1 Git Rollback

- **Before merging to `development`:** Abandon or reset the migration branch cleanly back to the Phase 1 baseline:
  ```bash
  git checkout development
  git reset --hard 0bb24059221a9c13ee9d6775fc2ceacc5b1305cf
  git branch -D refactor/monorepo-phase2
  ```
- **After merging to `development` or `main`:** Do **not** rewrite history or force-push. Revert the merge commit cleanly:
  ```bash
  git revert -m 1 <MERGE_COMMIT_SHA>
  ```

### 7.2 Vercel & Hosting Rollback

1. **Frontend (Vercel):** In Vercel Dashboard for `web-pulse-analytics` (V1), `web-pulse-analytics-beta` (V2), and `web-pulse-analytics-marketting` (Marketing), promote the last green pre-migration deployment and restore the prior Root Directory (`apps/v1`, `apps/v2`, `apps/marketing`) if altered.
2. **Backend (Node 22 Host):** Roll back the Render/Railway/VPS container or release directly to commit `0bb2405` (`cd backend && npm ci && npm start`).

### 7.3 Database Rollback Policy

- **Never** run `DROP TABLE`, `DROP SCHEMA`, or `supabase db reset` against production `brjltpxgthgjiaufycvc`.
- Because Phase 2 restructuring performs **zero live DB mutations** until Stage 6, rolling back code to `0bb2405` requires zero database rollback.
- If a later additive migration causes an issue in staging/production, author a **forward-fixing** additive migration (or restore Supabase Point-in-Time Recovery only in case of data corruption).
