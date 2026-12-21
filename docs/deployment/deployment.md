# Deployment & Infrastructure Guide

This guide covers deploying WebPulse Analytics across development, beta, and production environments. The npm workspaces monorepo ships three independent Vite SPAs (`packages/marketing`, `packages/web-v1`, `packages/web-v2`), a standalone tracker SDK (`packages/tracker`), shared packages (`shared/*`), one API with persistent Node.js and Vercel Functions entry points (`packages/server`), and Supabase Postgres migrations (`supabase/migrations/`). Database migrations are **never** auto-applied by CI, deployment workflows, or releases.

- [Target Architecture & Branch Mapping](#target-architecture--branch-mapping)
- [Automated GitHub Actions Workflows](#automated-github-actions-workflows)
- [Architecture Summary](#architecture-summary)
- [Prerequisites](#prerequisites)
- [1. Deploy the Backend API](#1-deploy-the-backend-api)
- [2. Deploy the Frontends (Vercel)](#2-deploy-the-frontends-vercel)
- [3. Docker Self-Hosting](#3-docker-self-hosting)
- [4. Apply Database Migrations](#4-apply-database-migrations)
- [5. Configure DNS, Cookies, and HTTPS](#5-configure-dns-cookies-and-https)
- [6. Post-Deploy Verification](#6-post-deploy-verification)
- [7. Vercel Migration Checklist & Rollback](#7-vercel-migration-checklist--rollback)

---

## Target Architecture & Branch Mapping

| Branch | GitHub Environment | Target Component | Canonical Domain | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **`development`** | `development` | All workspace apps (preview) | Ephemeral / Preview | Development integration and preview testing |
| **`beta`** *(planned)* | `beta` | `packages/web-v2` (`webpulse-v2`) | `https://beta.webpulseanalytics.tech` | Opt-in Beta Observatory testing (Pro/Max/Enterprise) |
| **`main`** | `production` | `packages/marketing`, `packages/web-v1`, `packages/server` | `https://webpulseanalytics.tech`, `https://app.webpulseanalytics.tech`, `https://api.webpulseanalytics.tech` | Live stable production infrastructure |

> [!IMPORTANT]
> **Product Hierarchy Guarantee:** `packages/web-v1` is the designated stable production dashboard. `packages/web-v2` is strictly an opt-in Beta dashboard and must **never** be deployed into `production` (enforced by `.github/workflows/deploy.yml` and `deploy-v2.yml`).

Related runbooks:
- [Vercel Monorepo Deployment Guide](vercel.md)
- [GitHub Environments Configuration](github-environments.md)
- [Branching Strategy](../development/branching-strategy.md)
- [Branch Protection & Ruleset Guide](branch-protection.md)
- [Rollback & Disaster Recovery](../architecture/rollback.md)

---

## Automated GitHub Actions Workflows

The Deploy Orchestrator is held. The following files describe the workflow definitions in `.github/workflows/`. Keep the orchestrator disabled and follow the [release runbook](dual-release.md) for approved changes.

- **`deploy.yml`:** Central orchestrator triggered on push to `development`, `beta`, `main`, or `workflow_dispatch`.
- **`deploy-marketing.yml`:** Builds `webpulse-marketing` from root workspaces, packages `.vercel/output` (COOP header + SPA rewrite), and deploys prebuilt artifacts to Vercel (`development` or `production`).
- **`deploy-v1.yml`:** Builds `webpulse-v1` and deploys prebuilt artifacts to Vercel (`development` or `production`).
- **`deploy-v2.yml`:** Builds `webpulse-v2` and deploys prebuilt artifacts to Vercel (`development` or `beta`; explicitly blocks `production`).
- **`deploy-backend.yml`:** Runs syntax, lint, typecheck, and `node --test` suites on `@webpulse/server`, then triggers `BACKEND_DEPLOY_WEBHOOK_URL` (`RENDER_DEPLOY_HOOK_URL`) or `RAILWAY_TOKEN` on a persistent Node 22 host.

---

## Architecture Summary

| Component | Package | Deployment Target |
| :--- | :--- | :--- |
| **Marketing** | `packages/marketing` (`webpulse-marketing`) | Vercel (`webpulse-site`) |
| **V1 Dashboard** | `packages/web-v1` (`webpulse-v1`) | Vercel (`webpulse-v1`) |
| **V2 Beta Dashboard** | `packages/web-v2` (`webpulse-v2`) | Vercel (`webpulse-beta`) |
| **Backend API & Socket.IO** | `packages/server` (`@webpulse/server`) | Vercel (`webpulse-api`) for Cloud or persistent Node 24 for self-hosting |
| **Tracker SDK** | `packages/tracker` (`@webpulse/tracker`) | Bundled into `@webpulse/server` + CDN (`cdn.webpulseanalytics.tech/tracker.js`) |
| **Database** | `supabase/` | Supabase PostgreSQL 17 (manual migrations only) |

> [!WARNING]
> Cloud uses `packages/server/api/index.js` with `WP_RUNTIME=vercel-functions`, distributed sockets, shared rate limits and external cleanup. Persistent Node runs `src/server.js`. Keep listeners and retention timers out of the Functions entry point.

---

## Prerequisites

- Supabase project with reviewed migrations applied (see [Database Migrations](../database/migrations.md))
- Node.js 24 and npm 10 or later for source development
- Vercel projects for the three frontend SPAs (see [Vercel Deployment Guide](vercel.md))
- HTTPS custom domains under `webpulseanalytics.tech`
- Optional provider keys (`GOOGLE_CLIENT_ID`/`SECRET`, `RAZORPAY_KEY_ID`/`SECRET`, `RESEND_API_KEY`, `CLOUDINARY_*`, `TELEGRAM_BOT_TOKEN`)

---

## 1. Deploy the Backend API

### Host Requirements & Commands

- **Runtime:** Node.js 24 or later
- **Build from repo root (required for workspace resolution):**
  ```bash
  npm ci
  npm --workspace=@webpulse/tracker run build
  ```
- **Start command:**
  ```bash
  npm run start:server   # runs `npm --workspace=@webpulse/server run start` -> `node src/server.js`
  ```
- **Health check endpoint:** `GET /health` (or `GET /api/v1/health`) returning HTTP `200` JSON `{ status: "ok", service: "webpulse-server", ... }` (`GET /` also returns HTTP `200` text banner).
- **Never** execute `supabase db push` or `supabase/seed.sql` from backend startup hooks.

### Required & Core Server Environment Variables

| Variable | Required | Notes |
| :--- | :---: | :--- |
| `NODE_ENV` | Yes | `production` |
| `CLOUD_MODE` | Yes | `true` for managed Cloud, `false` for Community |
| `BILLING_ENABLED` / `BILLING_HOLD` | Yes | Keep `false` / `true` in both editions |
| `PORT` | Host-set | Defaults to `3000` (`DEFAULT_DEV_PORTS.API`) |
| `BACKEND_URL` | Recommended | `https://api.webpulseanalytics.tech` |
| `FRONTEND_URL` | Yes | Primary dashboard origin (`https://app.webpulseanalytics.tech`) |
| `FRONTEND_URLS` | Yes | Comma-separated credentialed CORS & Socket.IO origins (no wildcards or `*.vercel.app`) |
| `V1_FRONTEND_URL` / `V2_FRONTEND_URL` / `MARKETING_FRONTEND_URL` | Optional | Individual origin overrides merged into `allowedOrigins` |
| `COOKIE_DOMAIN` | Prod SSO | `.webpulseanalytics.tech` for shared subdomain cookies |
| `JWT_SECRET` | Yes | Strong random HMAC secret (server fails fast if missing) |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_SERVICE_KEY` | Yes | Server-only `service_role` key (never expose to frontends) |
| `STRICT_ORIGIN_VERIFICATION` | Optional | Set `true` to reject `trk_*` ingestion when a project has `0` verified origins |
| `REQUIRE_API_KEY_FOR_ANALYTICS` | Optional | Set `true` to require secret `wpk_*` keys on `GET /api/v1/analytics/count` |

See root [`.env.example`](../../.env.example) for the complete 35-variable catalog and classification.

### Socket.IO, CORS & Security Headers

- `packages/server/src/config/origins.js` builds `allowedOrigins` from `PRODUCTION_ORIGINS`, `FRONTEND_URLS`, `FRONTEND_URL`, `V1_FRONTEND_URL`, `V2_FRONTEND_URL`, `MARKETING_FRONTEND_URL` (plus dev `localhost`/`127.0.0.1` ports in non-production).
- Both HTTP API CORS (`app.js`) and Socket.IO `cors` + `allowRequest` (`server.js`) enforce `isAllowedOrigin`.
- Public tracking routes (`/api/track/*`, `/api/v1/track/*`, `/api/v1/analytics/count`) use `trackingCors.js` and never send `Access-Control-Allow-Credentials` for customer-site origins.

---

## 2. Deploy the Frontends (Vercel)

Because `packages/web-v1`, `packages/web-v2`, and `packages/marketing` import workspace packages `@webpulse/constants` and `@webpulse/utilities` from `shared/*`, Vercel builds must either install from the root lockfile or use CI `--prebuilt` outputs.

See the complete per-project configuration in [Vercel Deployment Guide](vercel.md).

Summary of build-time `VITE_*` variables (compiled publicly into Vite bundles — **never** include `VITE_SUPABASE_*` or secrets):

| Variable | Marketing | V1 | V2 | Notes |
| :--- | :---: | :---: | :---: | :--- |
| `VITE_API_URL` | Yes | Yes | Yes | `https://api.webpulseanalytics.tech/api` |
| `VITE_SOCKET_URL` | Optional | Optional | Optional | `https://api.webpulseanalytics.tech` |
| `VITE_ENABLE_SOCKET` | Optional | Optional | Optional | Set `false` to disable Socket.IO |
| `VITE_MARKETING_URL` | Yes | Yes | Yes | `https://webpulseanalytics.tech` |
| `VITE_APP_URL` | Yes | Optional | Optional | Default dashboard URL (`https://app.webpulseanalytics.tech`) |
| `VITE_V1_APP_URL` | Yes | Optional | Yes | `https://app.webpulseanalytics.tech` |
| `VITE_V2_APP_URL` | Yes | Yes | Optional | `https://beta.webpulseanalytics.tech` |
| `VITE_GOOGLE_CLIENT_ID` | Optional | Optional | Optional | Public Google OAuth client ID |
| `VITE_RAZORPAY_KEY_ID` | — | Optional | — | Public Razorpay checkout key (V1 billing) |

---

## 3. Docker Self-Hosting

Choose the [edition and database](mode-verification.md) first. Follow the [Community setup guide](community.md) for local database, email and Redis preparation.

The repository ships a root [`docker-compose.yml`](../../docker-compose.yml) and multi-stage [`packages/server/Dockerfile`](../../packages/server/Dockerfile) (`node:24-alpine`, non-root `USER node`, port `3000`, `/health` check):

```bash
# Backend API + Socket.IO only (default)
docker compose up -d --build server

# Backend + local @webpulse/tracker CDN simulator (:8080)
docker compose --profile cdn up -d --build

# Full local stack (server + tracker-cdn + web-v1 + web-v2 + marketing)
docker compose --profile full up -d --build
```

Docker Compose expects an external or local Supabase instance (`SUPABASE_URL` and `SUPABASE_SERVICE_KEY` in root `.env`).

---

## 4. Apply Database Migrations

Apply only missing, reviewed SQL in the [dual-deployment runbook](dual-release.md) after backup, isolated rehearsal and approval. Preserve existing sessions and usage. Keep seed and reset commands away from production.

---

## 5. Configure DNS, Cookies, and HTTPS

| Surface | Canonical Domain | Target |
| :--- | :--- | :--- |
| **Marketing** | `webpulseanalytics.tech`, `www.webpulseanalytics.tech` | Vercel `webpulse-site` |
| **Documentation** | [www.docs.webpulseanalytics.tech](https://www.docs.webpulseanalytics.tech/) | Same `webpulse-site` deployment and [docs routing checks](docs-host.md) |
| **Stable V1** | `app.webpulseanalytics.tech` | Vercel `webpulse-v1` |
| **Beta V2** | `beta.webpulseanalytics.tech` | Vercel `webpulse-beta` |
| **Backend API** | `api.webpulseanalytics.tech` | Vercel `webpulse-api` |
| **Tracker CDN** | `cdn.webpulseanalytics.tech/tracker.js` | Vercel `webpulse-site` serving the configured tracker bundle |

Set `COOKIE_DOMAIN=.webpulseanalytics.tech` on `@webpulse/server` (`auth.controller.js` issues `HttpOnly`, `Secure` in production, `SameSite=Lax` cookies) so V1 and V2 share authenticated sessions under `*.webpulseanalytics.tech`.

---

## 6. Post-Deploy Verification

1. Verify `GET https://api.webpulseanalytics.tech/health` returns `200` `{ "status": "ok", ... }`.
2. Verify `GET https://api.webpulseanalytics.tech/api/v1/track/script.js` returns `200` `application/javascript`.
3. Verify Marketing, V1, and V2 load with zero console/CSP errors and survive deep-link refreshes (`/dashboard/projects`).
4. Verify sign-in cookie (`HttpOnly`, `Secure`, `COOKIE_DOMAIN`), CSRF `X-Requested-With` header enforcement, and Socket.IO upgrade.
5. Verify tracking ingestion (`POST /api/v1/track/events`) and dashboard updates on isolated fixtures. Keep production audits read-only.

---

## 7. Vercel Migration Checklist & Rollback

- **Vercel cutover steps & Root Directory settings:** See [Vercel Deployment Guide](vercel.md).
- **Emergency rollback runbook:** See [Rollback & Disaster Recovery](../architecture/rollback.md).
- **Security verification:** See [Security Audit & Posture](../security/security-audit.md).
