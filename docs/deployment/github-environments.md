# GitHub Environments Architecture & Configuration

This guide details the GitHub Environments configuration for **WebPulse Analytics**, defining deployment boundaries, secret segregation, environment variables, and manual approval gates across the monorepo.

---

## 1. Environments Overview

| Environment | Purpose | Canonical Branch | Deployment Target & Domain |
| :--- | :--- | :--- | :--- |
| **`development`** | Preview testing & internal integration | `development` | Previews for `packages/marketing`, `packages/web-v1`, `packages/web-v2`, and dev `@webpulse/server` |
| **`beta`** | V2 Beta Observatory isolated preview | `beta` *(pre-configured)* | `packages/web-v2` at `https://beta.webpulseanalytics.tech` |
| **`production`** | Live stable production infrastructure | `main` | `packages/marketing` (`webpulseanalytics.tech`), `packages/web-v1` (`app.webpulseanalytics.tech`), `packages/server` (`api.webpulseanalytics.tech`) |

> [!IMPORTANT]
> **Product Hierarchy Guarantee:** `packages/web-v1` (`webpulse-v1`) is the stable production dashboard. `packages/web-v2` (`webpulse-v2`) is an opt-in Beta dashboard and must **never** be deployed into `production` (enforced by `.github/workflows/deploy.yml` and `deploy-v2.yml`).
>
> **Branch Constraint:** `main` is the sole production deployment branch; no separate `production` branch exists.

---

## 2. Environment Protection Rules

Configure under GitHub **Settings** → **Environments**:

- **`production`:** Restrict deployments exclusively to `main`; enable **Required reviewers** (repository maintainers); optional 5-minute wait timer.
- **`beta`:** Restrict deployments exclusively to `beta` (when active).
- **`development`:** Restrict deployments to `development`; no required reviewers for fast preview feedback.

---

## 3. Secret Segregation & Configuration Matrix

**Never share credentials between `production` and `development`.**

| Secret Name | GitHub Environments | Description |
| :--- | :--- | :--- |
| `VERCEL_TOKEN` | `development`, `beta`, `production` | Vercel automation token for `--prebuilt` deploys |
| `VERCEL_ORG_ID` | `development`, `beta`, `production` | Vercel team/scope ID |
| `VERCEL_PROJECT_ID_MARKETING` | `development`, `production` | Vercel Project ID for `web-pulse-analytics-marketting` (`packages/marketing`) |
| `VERCEL_PROJECT_ID_V1` | `development`, `production` | Vercel Project ID for `web-pulse-analytics` (`packages/web-v1`) |
| `VERCEL_PROJECT_ID_V2` | `development`, `beta` | Vercel Project ID for `web-pulse-analytics-beta` (`packages/web-v2`) |
| `BACKEND_DEPLOY_WEBHOOK_URL` | `development`, `production` | Deploy hook for persistent Node 22 host (`packages/server`, falls back to `RENDER_DEPLOY_HOOK_URL`) |
| `RAILWAY_TOKEN` | `development`, `production` | Optional Railway CLI token for persistent backend deploy |

Backend runtime secrets (`JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `GOOGLE_CLIENT_SECRET`, `RAZORPAY_KEY_SECRET`, `RESEND_API_KEY`, `CLOUDINARY_API_SECRET`, `TELEGRAM_BOT_TOKEN`) live strictly on the persistent Node 22 backend host—never in frontend Vercel projects or client bundles.

---

## 4. Workflow-Injected Build Variables

`.github/workflows/deploy-{v1,v2,marketing}.yml` inject public `VITE_*` URLs per environment at build time:

### `production` (`deploy-marketing.yml`, `deploy-v1.yml`)
```ini
VITE_API_URL=https://api.webpulseanalytics.tech/api
VITE_SOCKET_URL=https://api.webpulseanalytics.tech
VITE_APP_URL=https://app.webpulseanalytics.tech
VITE_V1_APP_URL=https://app.webpulseanalytics.tech
VITE_V2_APP_URL=https://beta.webpulseanalytics.tech
VITE_MARKETING_URL=https://webpulseanalytics.tech
```

### `beta` (`deploy-v2.yml`)
```ini
VITE_API_URL=https://api.webpulseanalytics.tech/api
VITE_SOCKET_URL=https://api.webpulseanalytics.tech
VITE_V1_APP_URL=https://app.webpulseanalytics.tech
VITE_MARKETING_URL=https://webpulseanalytics.tech
```

### `development`
```ini
VITE_API_URL=http://localhost:3000/api
VITE_SOCKET_URL=http://localhost:3000
VITE_APP_URL=http://localhost:5173
VITE_V1_APP_URL=http://localhost:5173
VITE_V2_APP_URL=http://localhost:5175
VITE_MARKETING_URL=http://localhost:5174
```

---

## 5. Vercel Integration & Historical Records

- **Preserve Historical Environments:** Do not delete legacy GitHub deployment history.
- **Single Deploy Trigger:** Detach or disable automatic Vercel Git pushes so GitHub Actions (`.github/workflows/deploy.yml`) remains the controlled deploy driver after CI checks pass.
- **No Serverless Backend:** Keep legacy `web-pulse-analytics-backend` on Vercel detached/retired; `@webpulse/server` runs exclusively on a persistent Node 22 host. See [Vercel Deployment Guide](vercel.md) and [Deployment Guide](deployment.md).
