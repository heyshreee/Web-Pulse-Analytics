# Vercel Monorepo Deployment Guide

This guide documents the exact Vercel configuration for WebPulse Analytics after the Phase 2 npm workspaces restructuring (`apps/*` → `packages/*` + `shared/*`).

> [!IMPORTANT]
> **Operational Boundary:** **Never auto-modify production Vercel project settings, domains, or environment variables** during automated builds or PRs. Update Root Directory and Install Command settings only during a deliberate, reviewed cutover window, or deploy via the CI `--prebuilt` workflows (`.github/workflows/deploy-*.yml`).

---

## 1. Vercel Project Inventory (4 Projects)

| Vercel Project Name | Workspace Path | Package Name | Production Domain | Status |
| :--- | :--- | :--- | :--- | :--- |
| **`web-pulse-analytics`** | `packages/web-v1` | `webpulse-v1` | `https://app.webpulseanalytics.tech` | Active — Stable V1 Console (`main` → `production`) |
| **`web-pulse-analytics-beta`** | `packages/web-v2` | `webpulse-v2` | `https://beta.webpulseanalytics.tech` | Active — Beta V2 Observatory (`beta` / preview; **never `production`**) |
| **`web-pulse-analytics-marketting`** | `packages/marketing` | `webpulse-marketing` | `https://webpulseanalytics.tech` (`www`) | Active — Public Marketing & Docs (`main` → `production`) |
| **`web-pulse-analytics-backend`** | *(Retired)* | `@webpulse/server` | `https://api.webpulseanalytics.tech` | **RETIRED from Vercel Serverless** — runs on persistent Node 22 host |

> [!WARNING]
> **Why `web-pulse-analytics-backend` is Retired:** `@webpulse/server` (`packages/server`) relies on long-lived Socket.IO WebSocket connections, hourly `setInterval` cleanup jobs, and `geoip-lite` lookup data. `backend/vercel.json` was removed (`d2723c4`). Deploy `@webpulse/server` exclusively to a persistent Node 22 host (Render, Railway, Fly.io, or Docker/VPS) via [`.github/workflows/deploy-backend.yml`](../../.github/workflows/deploy-backend.yml).

---

## 2. Root-Lockfile Workspace Resolution Constraint

All per-package `package-lock.json` files were consolidated into a single root [`package-lock.json`](../../package-lock.json), and all three frontend apps depend directly on internal workspace packages:

- `@webpulse/constants` (`shared/constants`)
- `@webpulse/utilities` (`shared/utilities`)

Because of npm workspace hoisting and cross-package imports into `shared/*`, running `npm ci` inside `packages/web-v1` in isolation (without access to repository root `package.json`, `package-lock.json`, and `shared/*`) **will fail** module resolution.

You have **two supported deployment modes**:

1. **Mode A (Recommended): GitHub Actions Prebuilt Deploys (`.github/workflows/deploy-*.yml`)** — CI installs at repository root (`npm ci`), builds the workspace, constructs `.vercel/output` (Build Output API v3), and runs `vercel deploy --prebuilt` without needing Vercel to run remote builds.
2. **Mode B: Vercel Git / Dashboard Builds with Root Directory = `packages/<app>`** — Requires enabling **"Include source files outside of the Root Directory"** and setting **Install Command** to `cd ../.. && npm ci`.

---

## 3. Exact Per-Project Vercel Dashboard Settings

### 3.1 `web-pulse-analytics` (Stable V1 — `packages/web-v1`)

| Setting | Value (Vercel Git Build) | Value (CI `--prebuilt` Mode) |
| :--- | :--- | :--- |
| **Root Directory** | `packages/web-v1` | `packages/web-v1` (or `.` when deploying from root) |
| **Include files outside Root Directory** | **Enabled** (Required for `shared/*` + root lockfile) | N/A |
| **Framework Preset** | `Vite` | `Vite` |
| **Node.js Version** | `22.x` | `22.x` |
| **Install Command** | `cd ../.. && npm ci` | Skipped (`--prebuilt`) |
| **Build Command** | `npm run build` | Prebuilt in GitHub Actions |
| **Output Directory** | `dist` | `.vercel/output` |

**Build-Time Environment Variables (`VITE_*` — Public):**

| Variable | Production Value (`main`) | Preview / Dev Value |
| :--- | :--- | :--- |
| `VITE_API_URL` | `https://api.webpulseanalytics.tech/api` | Preview backend URL or `http://localhost:3000/api` |
| `VITE_SOCKET_URL` | `https://api.webpulseanalytics.tech` | Preview socket URL or `http://localhost:3000` |
| `VITE_ENABLE_SOCKET` | `true` | `true` |
| `VITE_MARKETING_URL` | `https://webpulseanalytics.tech` | Preview marketing URL |
| `VITE_V2_APP_URL` | `https://beta.webpulseanalytics.tech` | Preview V2 URL |
| `VITE_APP_URL` / `VITE_V1_APP_URL` | `https://app.webpulseanalytics.tech` *(optional)* | Preview V1 URL |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth Client ID *(optional)* | Dev client ID |
| `VITE_RAZORPAY_KEY_ID` | Razorpay publishable key ID *(optional)* | Test key ID |

---

### 3.2 `web-pulse-analytics-beta` (Beta V2 — `packages/web-v2`)

| Setting | Value (Vercel Git Build) | Value (CI `--prebuilt` Mode) |
| :--- | :--- | :--- |
| **Root Directory** | `packages/web-v2` | `packages/web-v2` (or `.`) |
| **Include files outside Root Directory** | **Enabled** | N/A |
| **Framework Preset** | `Vite` | `Vite` |
| **Node.js Version** | `22.x` | `22.x` |
| **Install Command** | `cd ../.. && npm ci` | Skipped (`--prebuilt`) |
| **Build Command** | `npm run build` | Prebuilt in GitHub Actions |
| **Output Directory** | `dist` | `.vercel/output` |

**Build-Time Environment Variables (`VITE_*` — Public):**

| Variable | Beta Value (`beta`) | Preview / Dev Value |
| :--- | :--- | :--- |
| `VITE_API_URL` | `https://api.webpulseanalytics.tech/api` | Preview backend URL or `http://localhost:3000/api` |
| `VITE_SOCKET_URL` | `https://api.webpulseanalytics.tech` | Preview socket URL or `http://localhost:3000` |
| `VITE_ENABLE_SOCKET` | `true` | `true` |
| `VITE_MARKETING_URL` | `https://webpulseanalytics.tech` | Preview marketing URL |
| `VITE_V1_APP_URL` | `https://app.webpulseanalytics.tech` | Preview V1 URL |
| `VITE_V2_APP_URL` | `https://beta.webpulseanalytics.tech` *(optional)* | Preview V2 URL |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth Client ID *(optional)* | Dev client ID |

---

### 3.3 `web-pulse-analytics-marketting` (Marketing — `packages/marketing`)

| Setting | Value (Vercel Git Build) | Value (CI `--prebuilt` Mode) |
| :--- | :--- | :--- |
| **Root Directory** | `packages/marketing` | `packages/marketing` (or `.`) |
| **Include files outside Root Directory** | **Enabled** | N/A |
| **Framework Preset** | `Vite` | `Vite` |
| **Node.js Version** | `22.x` | `22.x` |
| **Install Command** | `cd ../.. && npm ci` | Skipped (`--prebuilt`) |
| **Build Command** | `npm run build` | Prebuilt in GitHub Actions |
| **Output Directory** | `dist` | `.vercel/output` |

**Build-Time Environment Variables (`VITE_*` — Public):**

| Variable | Production Value (`main`) | Preview / Dev Value |
| :--- | :--- | :--- |
| `VITE_API_URL` | `https://api.webpulseanalytics.tech/api` | Preview backend URL or `http://localhost:3000/api` |
| `VITE_SOCKET_URL` | `https://api.webpulseanalytics.tech` *(optional)* | Preview socket URL |
| `VITE_APP_URL` | `https://app.webpulseanalytics.tech` | Preview V1 URL |
| `VITE_V1_APP_URL` | `https://app.webpulseanalytics.tech` | Preview V1 URL |
| `VITE_V2_APP_URL` | `https://beta.webpulseanalytics.tech` | Preview V2 URL |
| `VITE_MARKETING_URL` | `https://webpulseanalytics.tech` | Preview marketing URL |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth Client ID *(optional)* | Dev client ID |

> [!CAUTION]
> Never set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`, `JWT_SECRET`, `RAZORPAY_KEY_SECRET`, or `GOOGLE_CLIENT_SECRET` in any frontend Vercel project. `VITE_SUPABASE_*` variables were removed from all frontend `.env.example` templates because frontends never query Supabase directly.

---

## 4. SPA Rewrites, COOP Headers & CDN Assets

### 4.1 `vercel.json` Headers & Rewrites

Each frontend package maintains an identical [`vercel.json`](../../packages/web-v1/vercel.json):

```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        {
          "key": "Cross-Origin-Opener-Policy",
          "value": "same-origin-allow-popups"
        }
      ]
    }
  ],
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```

- **`Cross-Origin-Opener-Policy: same-origin-allow-popups`:** Required so `@react-oauth/google` sign-in popups can communicate back to the parent SPA window.
- **SPA Rewrite (`/(.*)` → `/index.html`):** Prevents HTTP 404 on deep-linked routes (`/dashboard/projects`, `/share/:shareToken`, `/docs/*`).

### 4.2 Static & CDN Asset Paths

- **Per-App Static Assets (`packages/*/public/`):** Copied directly into `dist/` by Vite (`favicon.ico`, `Pixel Pulse W Logo.png`, `robots.txt` / `sitemap.xml` pointing to `app.webpulseanalytics.tech` on V1 and `beta.webpulseanalytics.tech` on V2, plus `illustrations/*`, `blog/*`, and `docs/*` on Marketing).
- **Tracker CDN (`https://cdn.webpulseanalytics.tech/tracker.js`):** Serves the compiled, minified IIFE output of `@webpulse/tracker` (`packages/tracker/dist/tracker.min.js`) separately from the Vercel dashboard projects.

---

## 5. GitHub Actions Prebuilt Workflows (`.github/workflows/deploy-*.yml`)

`.github/workflows/deploy-v1.yml`, `deploy-v2.yml`, and `deploy-marketing.yml` implement a two-stage prebuilt pipeline:

1. **Unprivileged `build` job:**
   - Checks out the repo at `${{ github.sha }}` on Node `22`.
   - Runs `npm ci` at repository root (using root `package-lock.json`).
   - Builds `@webpulse/tracker`, then runs `lint`, `typecheck`, `test`, and `build` for the target workspace (`webpulse-v1`, `webpulse-v2`, or `webpulse-marketing`) with environment-appropriate `VITE_*` variables.
   - Computes SHA-256 artifact checksums and uploads `packages/<app>/dist`.
2. **Environment-scoped `deploy` job:**
   - Downloads the verified `dist` artifact into `packages/<app>/dist` (no `ln -s` symlink workaround needed).
   - Assembles Vercel Build Output API v3 directly under `packages/<app>/.vercel/output/`:
     - Copies `dist/.` to `.vercel/output/static/`.
     - Writes `.vercel/output/config.json` (`version: 3`) applying `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `handle: "filesystem"`, and the `/(.*)` → `/index.html` SPA fallback.
   - Runs `npx --yes vercel@latest deploy --prebuilt --yes --token="$VERCEL_TOKEN" --project="$VERCEL_PROJECT_ID"` (passing `--prod` only for `production` on V1/Marketing and `beta` on V2).
   - When `dry_run: true`, validates `.vercel/output/` and exits without calling Vercel. When `VERCEL_TOKEN` / `VERCEL_PROJECT_ID` are unset, records `pending_configuration` cleanly; when configured, any failed deploy exits `1` loudly.

---

## 6. Preview Behavior & Backend CORS Synchronization

- **Preview URLs:** Every Vercel preview deployment receives a unique `*.vercel.app` URL.
- **CORS & Socket.IO Constraint:** `@webpulse/server` explicitly forbids wildcard `*.vercel.app` origins in `FRONTEND_URLS` (`packages/server/src/config/origins.js`) because credentialed auth responses must never trust arbitrary `vercel.app` apps. Add specific staging/preview origins explicitly to `FRONTEND_URLS` when testing authenticated flows against previews.
- **Recommended Cutover Practice:** Detach Vercel's automatic Git push integration so GitHub Actions (`.github/workflows/deploy.yml`) remains the sole gated deploy trigger after `CI` passes.

For emergency Vercel promotion rollback or restoring `apps/*` Root Directory settings, see [Rollback & Disaster Recovery](../architecture/rollback.md).
