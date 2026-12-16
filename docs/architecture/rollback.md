# WebPulse Analytics — Monorepo Migration Rollback & Recovery Runbook

This runbook documents the Phase 1/2 monorepo migration baseline, exact structural/config changes made after `0bb2405`, live database/Vercel status, and deterministic rollback procedures for Git, Vercel, Docker, and persistent Node hosting.

---

## 1. Pre-Migration Baseline (`0bb2405`)

- **Baseline Commit:** `0bb24059221a9c13ee9d6775fc2ceacc5b1305cf` (`0bb2405` on `development`; `origin/main` baseline at `2263b71`).
- **Original Folder & Config Layout at `0bb2405`:**
  - `apps/v1/` (`webpulse-v1`, independent `apps/v1/package-lock.json`)
  - `apps/v2/` (`webpulse-v2`, independent `apps/v2/package-lock.json`, `vite@^7.3.6`)
  - `apps/marketing/` (`webpulse-marketing`, independent `apps/marketing/package-lock.json`)
  - `backend/` (Express 5 + Socket.IO API, independent `backend/package-lock.json`, legacy `backend/vercel.json`, corrupted 2-line `backend/supabase_types.ts`, inline tracker template inside `backend/src/controllers/visitor.controller.js`)
  - Root `package.json` without `workspaces` (delegating via `npm --prefix apps/...` and `npm --prefix backend ...`)
  - Legacy `AGENT.md` (`1,051` lines), flat `docs/*.md`, duplicate `public/` (13 brand files) and duplicate `Pixel Pulse W Logo.png` copies at root and `apps/*/`
  - Empty untracked `test-prebuilt/`
  - `supabase/` with 12 migrations (`20261001000001`–`20261130000002`), no `supabase/config.toml`, no `supabase/seed.sql`
  - `scripts/`: `check-syntax.mjs` and `check-migrations.mjs` only

---

## 2. Exact Migration Changes Applied (`0bb2405..0e2363d` + Governance)

### Commit Timeline on `development`

| Commit | Scope | Key Changes |
| :--- | :--- | :--- |
| `457fd20` | Architecture docs | Added `docs/architecture/current-state.md` and `docs/architecture/migration-plan.md` |
| `d2723c4` | Structural moves (`506` files) | `git mv apps/v1 -> packages/web-v1`, `apps/v2 -> packages/web-v2`, `apps/marketing -> packages/marketing`, `backend -> packages/server` (`@webpulse/server`); added root `workspaces: ["packages/*", "shared/*"]`, consolidated root `package-lock.json`, `VERSION` (`1.0.0`), `.npmrc`; deleted `public/`, duplicate `Pixel Pulse W Logo.png`, `test-prebuilt/`, `backend/vercel.json`, and 4 per-app `package-lock.json` files |
| `5885e18` | Database & Supabase | Added `supabase/config.toml`, local-only `supabase/seed.sql`, additive migration `20261210000001_reconcile_schema_and_pinning.sql`, reconciled `supabase/development_full_schema.sql`, hardened `scripts/check-migrations.mjs`, added `docs/database/{schema,migrations,rls-policies}.md` (replacing `docs/database-schema.md`); **zero historical migrations (`20261001*`–`20261130*`) altered** |
| `8ba1efa` | Tracker extraction | Created `packages/tracker` (`@webpulse/tracker` v`1.0.0`) with zero-dep browser SDK, `esbuild` bundle pipeline (`dist/tracker{,.min}.js`, `dist/index.mjs`, `dist/index.d.ts`), XSS-safe `renderTrackerScript`, and 18 `node:test` tests |
| `8519f88` | Shared packages | Created `shared/types` (`@webpulse/types`), `shared/constants` (`@webpulse/constants`), and `shared/utilities` (`@webpulse/utilities`) with `.d.ts` declarations, lint/typecheck scripts, and 20 `node:test` tests |
| `b6e8f67` | Lockfile sync | Updated root `package-lock.json` for `packages/tracker` and `shared/*` |
| `21075d5` | DevOps & Docker | Updated `.github/workflows/{ci,security,codeql,dependency-review,release,deploy*}.yml`, `.github/{CODEOWNERS,dependabot.yml,labels.yml,PULL_REQUEST_TEMPLATE.md,ISSUE_TEMPLATE/*}`, `.gitleaks.toml`, `.env.example`, `docker-compose.yml`, `packages/server/Dockerfile`, and `scripts/{check-env,verify-workspace,health-check}.js` |
| `e979fbc` | Frontend wiring | Wired `@webpulse/{constants,utilities}` across `packages/{web-v1,web-v2,marketing}`; pruned 15 unused deps in `marketing`, 4 in `web-v2`, 3 in `web-v1`; aligned `vite@^7.3.7`; fixed V2 `/socket.io` proxy, `:5000 -> :3000`, `socket` Outlet state, V1 `Projects.jsx` 30s poll, and React Compiler lint errors; added `scripts/typecheck.mjs` + `marketing/test/smoke.test.js`; removed unused `VITE_SUPABASE_*` from frontend `.env.example` |
| `452d5a0` | Server wiring & hardening | Wired `@webpulse/{tracker,constants,types,utilities}` into `@webpulse/server`; replaced `node-fetch` with Node 22 `fetch`; moved `test/` -> `tests/`; added `GET /health` & `/api/v1/health`; hardened `getTrackerScript` XSS/Host allowlist, PostgREST query guards, `getClientIp` (`req.ip`), `assertSafeWebhookTarget` DNS SSRF check, `visitorSocket.js` `project_members`, and controller fixes |
| `0e2363d` | Lockfile sync | Pruned lockfile entries after dependency cleanup (`package-lock.json`) |
| *Docs & Governance* | Root & `docs/` | Replaced `AGENT.md` with `AGENTS.md`; reorganized flat `docs/*.md` into `docs/{architecture,development,deployment,tracking,security,archive}/`; updated `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md` |

### Preserved Unchanged

- All 9 local gitignored `.env*` files moved intact into `packages/{web-v1,web-v2,marketing,server}/` and remain gitignored.
- All 12 historical migrations (`20261001000001`–`20261130000002`) remain byte-identical.
- V1 (`packages/web-v1`) and V2 (`packages/web-v2`) remain isolated UIs with preserved routes and contracts (`/api/track/*`, `/api/v1/track/*`, `window.tracker`, `data-site="auto"`).

---

## 3. Live Database & Vercel Status

- **Production Supabase (`brjltpxgthgjiaufycvc`):** **UNTOUCHED.** Zero SQL statements were executed against live Supabase during this migration. `supabase_migrations.schema_migrations` remains at its pre-migration state (`7` historical entries `20261001063232`–`20261011182612`; migrations `20261020000001`–`20261210000001` remain pending for a separate reviewed maintenance window). Rolling back application code to `0bb2405` requires **zero** database rollback.
- **Production Vercel Projects (`web-pulse-analytics`, `web-pulse-analytics-beta`, `web-pulse-analytics-marketting`):** **UNTOUCHED.** No Vercel project settings, domains, or environment variables were modified automatically.

---

## 4. Rollback Decision Matrix

| Severity | Impact | Primary Action | Target Resolution |
| :--- | :--- | :--- | :---: |
| **P0 (Critical Outage)** | API down, auth failing, ingestion failure | Promote previous known-good deployment on Vercel / Node 22 host | `< 5 min` |
| **P1 (Major Degradation)** | Broken route, build or WebSocket regression | Roll back affected host deployment + revert merge commit via PR | `< 15 min` |
| **P2 (Minor / Beta Only)** | Visual flaw or V2 Beta issue | Forward fix via standard PR targeting `development` | Normal cycle |

---

## 5. Exact Recovery Commands

### 5.1 Git Rollback

- **Before merging a migration branch into `development` or `main`:**
  ```bash
  git checkout development
  git reset --hard 0bb24059221a9c13ee9d6775fc2ceacc5b1305cf
  ```
- **After merging into `development` or `main` (NEVER force-push or rewrite shared history):**
  ```bash
  git checkout main   # or development
  git pull origin main
  git revert -m 1 <MERGE_COMMIT_SHA>
  git push origin main
  ```
- **Restoring original dependency state after checking out `0bb2405`:**
  ```bash
  npm --prefix backend ci
  npm --prefix apps/v1 ci
  npm --prefix apps/v2 ci
  npm --prefix apps/marketing ci
  ```

### 5.2 Vercel Frontend Rollback

1. **Instant Rollback (Fastest — Zero Rebuild):**
   - Open the affected Vercel project (`web-pulse-analytics`, `web-pulse-analytics-beta`, or `web-pulse-analytics-marketting`) → **Deployments** → `...` on the last green pre-migration deployment → **Promote to Production**.
2. **If Vercel Project Settings Were Changed to `packages/*`:**
   - Restore **Root Directory** back to `apps/v1`, `apps/v2`, or `apps/marketing` (and default Install Command `npm ci`) when rolling back to `0bb2405`.
3. **Via GitHub Actions (`workflow_dispatch`):**
   - Run `.github/workflows/deploy.yml` (or `deploy-{v1,v2,marketing}.yml`) from the known-good commit/tag targeting the appropriate GitHub Environment (`production` or `beta`).

### 5.3 Persistent Node 22 Backend & Docker Rollback

- **Render / Railway:** Open the backend service **Deploys** / **Events** tab and click **Rollback** to the last green container/deployment (`0bb2405` ran `cd backend && npm ci && npm start`; monorepo runs `npm ci && npm --workspace=@webpulse/tracker run build && npm run start:server`).
- **Docker / VPS:**
  ```bash
  # Roll back to a pre-migration commit or tag
  git checkout <KNOWN_GOOD_COMMIT_OR_TAG>
  docker compose down
  docker compose up -d --build server
  ```
  *(Note: `docker-compose.yml` was added after `0bb2405`. If rolling all the way back to `0bb2405`, start `backend` directly with `cd backend && npm ci && npm start` or keep your VPS process unit pointing at `backend/src/server.js`.)*

### 5.4 Database Rollback Policy

- **Never** run `DROP DATABASE`, `DROP SCHEMA`, `DROP TABLE`, `TRUNCATE`, or `supabase db reset` on production `brjltpxgthgjiaufycvc`.
- **Fix Forward:** If a future additive migration causes issues in staging or production, author a new additive forward-fixing migration (`YYYYMMDDHHMMSS_fix_*.sql`) or use Supabase Point-in-Time Recovery (PITR) for data corruption recovery.

---

## 6. Post-Rollback Verification Checklist

- [ ] `GET https://api.webpulseanalytics.tech/` (and `/health` on post-migration builds) returns HTTP `200`.
- [ ] `https://webpulseanalytics.tech`, `https://app.webpulseanalytics.tech`, and `https://beta.webpulseanalytics.tech` return HTTP `200` with zero console/CSP errors.
- [ ] Login sets `HttpOnly`, `Secure` cookies and Socket.IO connects cleanly.
- [ ] Public tracking (`GET /api/track/script.js` or `/api/v1/track/script.js` and `POST` ingestion) records events cleanly.
