# Getting Started (Local Development Quickstart)

Get WebPulse Analytics running locally in under 5 minutes using root npm workspaces.

- [Prerequisites](#prerequisites)
- [1. Clone & Install Dependencies](#1-clone--install-dependencies)
- [2. Configure Environment Variables](#2-configure-environment-variables)
- [3. Build `@webpulse/tracker`](#3-build-webpulsetracker)
- [4. Start the Applications](#4-start-the-applications)
- [5. Optional Local Supabase Database Setup](#5-optional-local-supabase-database-setup)
- [6. Verify & Run Checks](#6-verify--run-checks)
- [7. Troubleshooting](#7-troubleshooting)

---

## Prerequisites

- **Node.js `>=20.0.0`** (**Node 22 LTS** used in CI and Docker)
- **npm `>=10.0.0`**
- **Git**

### Credential Requirements by Contributor Area

- **Frontend UI (`packages/web-v1`, `packages/web-v2`, `packages/marketing`) & `@webpulse/tracker`:** You do **not** need production Supabase, Google OAuth, Razorpay, Resend, Cloudinary, or Telegram credentials to edit UI views, run unit/smoke tests, lint, typecheck, or build Vite bundles.
- **Backend API (`packages/server`) end-to-end persistence, auth, OAuth & billing:** Running `@webpulse/server` against live persistence requires `JWT_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_KEY` (from a personal Supabase dev project or local `supabase start`). Running server unit tests (`NODE_ENV=test`) works completely offline without external credentials.

---

## 1. Clone & Install Dependencies

Install all 8 workspace packages (`packages/*` and `shared/*`) in a single command from the repository root:

```bash
git clone https://github.com/heyshreee/Web-Pulse-Analytics.git
cd Web-Pulse-Analytics
npm install
```

> [!NOTE]
> Never run `npm install` inside individual `packages/*` or `shared/*` subdirectories; the root `package-lock.json` manages all workspaces together.

---

## 2. Configure Environment Variables

Validate the example templates first (safe — never prints secret values):

```bash
node scripts/check-env.js --mode=example
```

Copy only the templates you need:

```bash
# Backend API (required only if booting packages/server)
cp packages/server/.env.example packages/server/.env

# Frontend apps (optional locally — Vite defaults work out of the box with localhost:3000)
cp packages/web-v1/.env.example packages/web-v1/.env
cp packages/web-v2/.env.example packages/web-v2/.env
cp packages/marketing/.env.example packages/marketing/.env
```

Or copy the unified root [`.env.example`](../../.env.example) to `.env` if running via `docker compose`.

### Minimum Server Variables (`packages/server/.env`)

| Variable | Example / Dev Value | Notes |
| :--- | :--- | :--- |
| `PORT` | `3000` | Canonical local API & Socket.IO port (`DEFAULT_DEV_PORTS.API`) |
| `JWT_SECRET` | `replace-with-a-strong-random-string` | Required on server boot (`openssl rand -base64 32`) |
| `SUPABASE_URL` | `https://<your-ref>.supabase.co` | Or local `http://127.0.0.1:54321` via `supabase start` |
| `SUPABASE_SERVICE_KEY` | `<your-service-role-key>` | **Server-only.** Never prefix with `VITE_` |
| `FRONTEND_URL` | `http://localhost:5173` | Used for verification & password-reset links |
| `FRONTEND_URLS` | `http://localhost:5173,http://localhost:5174,http://localhost:5175` | CORS & Socket.IO allowlist |

Verify your active `.env` configuration (zero values printed):

```bash
node scripts/check-env.js --mode=env --target=all
```

---

## 3. Build `@webpulse/tracker`

`@webpulse/server` consumes `@webpulse/tracker`. Build its artifacts (`dist/tracker.js`, `dist/tracker.min.js`, `dist/index.mjs`, `dist/index.d.ts`) once before booting the backend:

```bash
npm --workspace=@webpulse/tracker run build
```

---

## 4. Start the Applications

Launch any combination of services from the repository root:

```bash
# Backend API & Socket.IO server -> http://localhost:3000
npm run dev:server

# Stable V1 Dashboard -> http://localhost:5173
npm run dev:v1

# Marketing Website -> http://localhost:5174
npm run dev:marketing

# Beta V2 Observatory -> http://localhost:5175
npm run dev:v2
```

All three frontend `vite.config.js` servers proxy `/api/v1` and `/api/track` (plus `/socket.io` WebSockets on V1 and V2) to `BACKEND_URL` (defaulting to `http://localhost:3000`).

---

## 5. Optional Local Supabase Database Setup

Database migrations (`13` files in [`supabase/migrations/`](../../supabase/migrations/)) are never auto-applied. To run a local PostgreSQL 17 stack with the Supabase CLI:

```bash
npx supabase start
```

1. [`supabase/config.toml`](../../supabase/config.toml) configures local API (`:54321`), Postgres 17 DB (`:54322`), Studio (`:54323`), and auth redirect URLs (`5173`, `5174`, `5175`).
2. Apply [`supabase/development_full_schema.sql`](../../supabase/development_full_schema.sql) to create all 11 pre-existing base tables plus all reconciled tables, indexes, RPCs, and RLS policies.
3. Seed the 5 canonical plans (`nano`..`enterprise`) locally using [`supabase/seed.sql`](../../supabase/seed.sql) (**never** run `seed.sql` on production).

See [Database Migrations](../database/migrations.md) and [Database Schema](../database/schema.md).

---

## 6. Verify & Run Checks

```bash
# Workspace manifest, lockfile & @webpulse/tracker isolation check
node scripts/verify-workspace.js

# Backend syntax & migration SQL static checks
npm run check:syntax
npm run check:migrations

# Workspace lint, typecheck, test, and build (run individually on low-memory hosts)
npm --workspace=@webpulse/tracker test
npm --workspace=@webpulse/types test
npm --workspace=@webpulse/constants test
npm --workspace=@webpulse/utilities test
npm run test:server
npm run test:v1
npm run test:v2
npm --workspace=webpulse-marketing test
```

If `@webpulse/server` is running locally on `:3000`, run the live health & tracker-script verification helper:

```bash
node scripts/health-check.js --url=http://localhost:3000
```

---

## 7. Troubleshooting

See [Troubleshooting](troubleshooting.md) for common fixes (`403 CORS_ORIGIN_DENIED`, `403 CSRF_PROTECTION`, `400 INVALID_TRACKING_ID`, `user_sessions` warnings, and Windows memory limits).
