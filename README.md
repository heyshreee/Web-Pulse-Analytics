<div align="center">
  <img src="assets/brand/logo.png" alt="WebPulse Analytics Logo" width="160" />
  <h1>WebPulse Analytics</h1>
  <p>
    <strong>Privacy-first, real-time web analytics &amp; telemetry platform.</strong><br />
    Cookie-free edge ingestion, sub-second Socket.IO streams, monochrome Studio dashboards, and PostgreSQL storage.
  </p>

  <p>
    <a href="https://github.com/heyshreee/Web-Pulse-Analytics/releases"><img src="https://img.shields.io/badge/version-1.0.0-111111.svg?style=flat-square" alt="Version 1.0.0" /></a>
    <a href="https://github.com/heyshreee/Web-Pulse-Analytics/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/heyshreee/Web-Pulse-Analytics/ci.yml?branch=main&style=flat-square&label=CI" alt="CI Status" /></a>
    <a href="https://github.com/heyshreee/Web-Pulse-Analytics/actions/workflows/security.yml"><img src="https://img.shields.io/github/actions/workflow/status/heyshreee/Web-Pulse-Analytics/security.yml?branch=main&style=flat-square&label=Security" alt="Security Status" /></a>
    <a href="https://github.com/heyshreee/Web-Pulse-Analytics/actions/workflows/codeql.yml"><img src="https://img.shields.io/github/actions/workflow/status/heyshreee/Web-Pulse-Analytics/codeql.yml?branch=main&style=flat-square&label=CodeQL" alt="CodeQL" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-111111.svg?style=flat-square" alt="License MIT" /></a>
    <a href="https://github.com/heyshreee/Web-Pulse-Analytics/issues"><img src="https://img.shields.io/github/issues/heyshreee/Web-Pulse-Analytics?style=flat-square" alt="Open Issues" /></a>
  </p>

  <p>
    <a href="docs/development/getting-started.md">Quickstart</a> ·
    <a href="docs/architecture/overview.md">Architecture</a> ·
    <a href="docs/tracking/sdk-guide.md">Tracker SDK</a> ·
    <a href="docs/tracking/api-reference.md">API Reference</a> ·
    <a href="DESIGN.md">Design System</a> ·
    <a href="CONTRIBUTING.md">Contributing</a>
  </p>
</div>

---

## 1. Introduction

WebPulse Analytics is an open-source, privacy-first web analytics platform organized as a unified **npm workspaces** monorepo (`packages/*` and `shared/*`). It separates public marketing, stable production analytics (**V1**), opt-in beta observability (**V2**), a zero-dependency browser collector (**`@webpulse/tracker`**), shared contracts (**`@webpulse/{types,constants,utilities}`**), and a persistent Express 5 + Socket.IO API (**`@webpulse/server`**) backed by Supabase PostgreSQL.

---

## 2. Product Overview

WebPulse keeps stable customer operations isolated from experimental analytics while sharing one backend API, database, and entitlement model:

- **Marketing Site (`packages/marketing`):** Public **Editorial Noir** landing page, pricing, interactive documentation, blog, legal policies, and portal redirects (`/login` → V1, `/beta/*` → V2).
- **Stable V1 Console (`packages/web-v1`):** Default production customer dashboard following the stark monochrome **v0 Playground Studio** design system ([DESIGN.md](DESIGN.md)), including projects, installation verification, Razorpay billing, share links, API keys, and session management.
- **Beta V2 Observatory (`packages/web-v2`):** Opt-in Beta dashboard (gated by `v2_beta` entitlement on `Pro`, `Max`, and `Enterprise`) adding dedicated views for visitors, sessions, pages, custom events, sources, 3D Three.js geography, live Socket.IO streams, alerts, and integrations.
- **Backend API & Realtime Server (`packages/server`):** Long-lived Node.js 22 service handling authentication, cross-subdomain `HttpOnly` SSO (`COOKIE_DOMAIN`), tracking ingestion, geo/UA enrichment, atomic quota checks, webhooks, PDF receipts, and Socket.IO broadcasts.
- **Tracker SDK (`packages/tracker`):** Standalone browser SDK (`dist/tracker.min.js`, `~8.4 KB` minified) plus XSS-safe server rendering (`renderTrackerScript`).

Screenshot capture conventions (`dashboard-v1.png`, `dashboard-v2.png`, `visitor-globe.png`) are documented in [docs/images/README.md](docs/images/README.md).

---

## 3. Main Features

- **Zero-Cookie Browser Collector (`@webpulse/tracker`):** Sets zero cookies and zero `localStorage` keys on tracked websites; supports `data-site="auto"`, `window.tracker.q` queuing, SPA `pushState`/`replaceState`/`popstate` hooks, and unload-safe `fetch(..., { keepalive: true })` + `navigator.sendBeacon` delivery.
- **Verified Exact-Origin Protection:** DNS TXT and `.well-known` domain ownership verification (`public.project_origins`) with strict origin checks and security alerting.
- **Real-Time Socket.IO Streams:** Authenticated WebSocket rooms (`user_${id}`, `project_${id}`) enforcing both project ownership and active `project_members` authorization.
- **Canonical 5-Tier Subscription & Entitlement System:** Enforced server-side via `@webpulse/constants`, `@webpulse/server`, and PostgreSQL RPCs (`legacy` aliases `free` → `nano`, `basic` → `lite`, `business` → `max`):

| Tier | Price (INR / USD) | Monthly Events | Projects | Verified Origins | Team Seats | Retention | Refresh | Access |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Nano** | `₹0` / `$0` | `10,000` | `1` | `3` | `1` | `7d` | `60s` | V1 Stable |
| **Lite** | `₹199` / `$2.49` | `100,000` | `3` | `10` | `3` | `30d` | `30s` | V1 Stable, Globe, Exports |
| **Pro** | `₹699` / `$8.99` | `1,000,000` | `10` | `10` | `3` | `90d` | `5s` | V1 + **V2 Beta**, Live Logs, Webhooks |
| **Max** | `₹1,999` / `$24.99` | `2,000,000` | `25` | `50` | `25` | `365d` | `5s` | V1 + **V2 Beta & Alpha**, Org Analytics, Audit Logs |
| **Enterprise** | `Custom` | `Negotiated` | `Custom` | `Custom` | `Custom` | `Custom` | `1s` | Dedicated SLA & Custom Controls |

See [docs/architecture/plans.md](docs/architecture/plans.md) for full rate-limit and feature matrices.

---

## 4. Architecture Diagram

```mermaid
flowchart LR
    Site["Tracked Visitor Browser"] -->|"GET /api/v1/track/script.js or cdn.webpulseanalytics.tech/tracker.js"| SDK["@webpulse/tracker<br/>(Zero-Dep Browser SDK)"]
    Site -->|"POST /api/v1/track/events<br/>(fetch keepalive / sendBeacon)"| API["@webpulse/server<br/>(Express 5 + Socket.IO :3000)"]

    Marketing["Marketing Site<br/>packages/marketing (:5174)"] -->|"Portals: /login, /beta/*"| V1
    V1["Stable V1 Console<br/>packages/web-v1 (:5173)"] <-->|"REST /api/v1/* + Socket.IO WS"| API
    V2["Beta V2 Observatory<br/>packages/web-v2 (:5175)"] <-->|"REST /api/v1/* + Socket.IO WS"| API

    Shared["shared/*<br/>(@webpulse/types, constants, utilities)"] -.-> V1
    Shared -.-> V2
    Shared -.-> Marketing
    Shared -.-> API
    SDK -.->|"renderTrackerScript()"| API

    API -->|"Service Role (@supabase/supabase-js)"| DB[("Supabase PostgreSQL 17<br/>(30 Tables, RLS Enabled)")]
```

---

## 5. Monorepo Structure

```text
Web-Pulse-Analytics/
├── packages/
│   ├── web-v1/               # webpulse-v1: Stable V1 production dashboard (:5173)
│   ├── web-v2/               # webpulse-v2: Beta V2 observatory dashboard (:5175)
│   ├── marketing/            # webpulse-marketing: Public website & docs (:5174)
│   ├── server/               # @webpulse/server: Express 5 + Socket.IO API (:3000) & Dockerfile
│   └── tracker/              # @webpulse/tracker: Standalone browser SDK & server renderer
├── shared/
│   ├── types/                # @webpulse/types: Supabase Database & domain JSDoc/TS types
│   ├── constants/            # @webpulse/constants: Plans, canonical domains, API routes, regexes
│   └── utilities/            # @webpulse/utilities: Pure URL, origin, API key & snippet helpers
├── supabase/
│   ├── config.toml           # Local Supabase CLI configuration (PostgreSQL 17)
│   ├── seed.sql              # Local-only seed for 5 canonical plans (never run on prod)
│   ├── development_full_schema.sql  # Idempotent fresh-DB local bootstrap schema
│   └── migrations/           # 13 forward-only additive SQL migrations
├── docs/
│   ├── architecture/         # overview.md, plans.md, current-state.md, migration-plan.md, rollback.md
│   ├── development/          # getting-started.md, branching-strategy.md, labels.md, troubleshooting.md
│   ├── deployment/           # deployment.md, vercel.md, github-environments.md, branch-protection.md
│   ├── database/             # schema.md, migrations.md, rls-policies.md
│   ├── tracking/             # sdk-guide.md, api-reference.md
│   ├── security/             # security-audit.md
│   ├── images/               # Screenshot capture placeholders
│   └── archive/              # Historical migration reports & superpowers plans/specs
├── scripts/                  # verify-workspace.js, check-env.js, check-syntax.mjs, check-migrations.mjs, health-check.js
├── .github/                  # Workflows (CI, security, CodeQL, deploy-*), templates, CODEOWNERS, labels.yml
├── assets/brand/             # Canonical brand marks and logos
├── AGENTS.md                 # Engineering & AI agent conventions
├── DESIGN.md                 # v0 Playground Studio monochrome design specification
├── docker-compose.yml        # Docker Compose stack (server, cdn, full, redis and proxy options)
├── package.json              # Root npm workspaces manifest
├── VERSION                   # Single version anchor (1.0.0)
├── CONTRIBUTING.md           # Contributor quickstart & governance
├── SECURITY.md               # Private vulnerability reporting policy
└── CHANGELOG.md              # Release history
```

---

## 6. Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend SPAs** | React `19.2`, Vite `7.3`, React Router `7.12`, Tailwind CSS `3.4`, Lucide React, Recharts `3.6`, Three.js `0.183`, Leaflet `1.9`, `socket.io-client` `4.8`, `@react-oauth/google` |
| **Tracker SDK** | Pure ES browser SDK built via `esbuild` (`@webpulse/tracker`, zero runtime dependencies) |
| **Shared Layer** | ESM + TypeScript declarations (`@webpulse/types`, `@webpulse/constants`, `@webpulse/utilities`) |
| **Backend API** | Node.js `22 LTS` (`>=20`), Express `5.2`, Socket.IO `4.8`, Helmet `8.1`, `express-rate-limit` `8.2`, `jsonwebtoken`, `bcryptjs`, `geoip-lite`, `ua-parser-js`, `pdfkit`, Razorpay, Resend, Cloudinary |
| **Database** | Supabase PostgreSQL `17`, Row Level Security (`RLS`), versioned SQL RPCs |
| **QA & Security** | Node native test runner (`node --test`), Vitest `5.1`, ESLint `9.39`, CodeQL, Gitleaks, Dependency Review, Docker |

---

## 7. Quickstart

Choose [self-hosted Community](docs/self-host-mode.md) for a private database and local login or [Cloud](docs/cloud-mode.md) for managed plan enforcement. Both use the [same analytics API](docs/architecture.md). For a refused connection on port 3000, start with [API troubleshooting](docs/troubleshooting.md).

[Check Cloud and Community locally and on deployed hosts](docs/manual-testing.md).

1. **Install prerequisites:** Node.js `>=20.0.0` (Node `22 LTS` recommended) and npm `>=10.0.0`.
2. **Clone and install all workspaces from root:**
   ```bash
   git clone https://github.com/heyshreee/Web-Pulse-Analytics.git
   cd Web-Pulse-Analytics
   npm install
   ```
3. **Verify templates & build `@webpulse/tracker`:**
   ```bash
   node scripts/check-env.js --mode=example
   npm --workspace=@webpulse/tracker run build
   ```
4. **Configure backend `.env`** (only needed if running `@webpulse/server` locally — frontend UI and `@webpulse/tracker` development do not require Supabase/OAuth/Razorpay keys):
   ```bash
   test -e packages/server/.env || cp packages/server/.env.example packages/server/.env
   ```

Replace placeholders with [local settings](docs/environment-variables.md) before starting the API. For a disposable database use `npm run dev:isolated` with its [local prerequisites](docs/troubleshooting.md). See [docs/development/getting-started.md](docs/development/getting-started.md) for the full walkthrough.

---

## 8. Local Dev Commands

Launch any workspace from the repository root:

```bash
npm run dev:server      # Express 5 + Socket.IO API -> http://localhost:3000
npm run dev:v1          # Stable V1 Dashboard     -> http://localhost:5173
npm run dev:marketing   # Marketing Website       -> http://localhost:5174
npm run dev:v2          # Beta V2 Observatory     -> http://localhost:5175
```

Embed `@webpulse/tracker` on any site:

```html
<script src="https://cdn.webpulseanalytics.tech/tracker.js" data-site="auto" defer></script>
<!-- Self-hosted alternative. Replace the example hosts and site ID. -->
<script src="https://site.example.test/tracker.js" data-api="https://api.example.test/api/v1" data-site="YOUR_TRACKING_ID" defer></script>
```

Verify a running backend with `node scripts/health-check.js --url=http://localhost:3000`. See [docs/tracking/sdk-guide.md](docs/tracking/sdk-guide.md) and [docs/tracking/api-reference.md](docs/tracking/api-reference.md).

---

## 9. Environment Configuration

- Root [`.env.example`](.env.example) distinguishes server settings and browser-visible `VITE_*` variables.
- Package-level templates live in `packages/{server,web-v1,web-v2,marketing}/.env.example`.
- Validate active environments safely without printing values:
  ```bash
  node scripts/check-env.js --mode=env --target=all
  ```
- Frontends never receive `SUPABASE_SERVICE_KEY` or unused `VITE_SUPABASE_*` variables.

---

## 10. Testing Instructions

```bash
# Workspace & static hygiene checks
node scripts/verify-workspace.js
node scripts/check-env.js --mode=example
npm run check:syntax
npm run check:migrations

# Workspace lint, typecheck, test, and build
npm --workspace=@webpulse/tracker run build
npm --workspace=@webpulse/tracker test
npm --workspace=@webpulse/types test
npm --workspace=@webpulse/constants test
npm --workspace=@webpulse/utilities test
npm run test:server   # runs node --test --test-concurrency=1 tests/*.test.js
npm run test:v1       # Vitest suite in packages/web-v1
npm run test:v2       # Vitest suite in packages/web-v2
npm --workspace=webpulse-marketing test
npm run lint
npm run typecheck
npm run build
```

*(Note: On memory-constrained Windows hosts, run frontend tests and Vite builds sequentially per workspace.)*

---

## 11. Database Migration Instructions

Review [versioned migrations](supabase/migrations/) separately from [fresh database installation](docs/database-migrations.md).

- **Local PostgreSQL 17 development** — choose exactly one baseline for an empty database. Never stack a bootstrap on an already migrated database.
- **Static validation:** Run `npm run check:migrations` (`scripts/check-migrations.mjs`).
- **Production** — keep audits read-only. Follow [backup and recovery](docs/backup-restore.md) and [release gates](docs/deployment.md). Every production migration requires separate approval.

See [docs/database/migrations.md](docs/database/migrations.md), [docs/database/schema.md](docs/database/schema.md), and [docs/database/rls-policies.md](docs/database/rls-policies.md).

---

## 12. Docker Self-Hosting

For a fresh local installation with its own database, follow the [self-host setup](docs/self-host-mode.md) and [security checklist](docs/security.md). The base commands below require a separately configured database API.

[`packages/server/Dockerfile`](packages/server/Dockerfile) builds a multi-stage `node:24-alpine` runtime running as non-root `USER node` on port `3000` with a `/health` check. Root [`docker-compose.yml`](docker-compose.yml) supports the following local configurations:

```bash
# Backend API + Socket.IO server only (default)
docker compose up -d --build server

# Backend + local @webpulse/tracker CDN simulator (http://localhost:8080/tracker.min.js)
docker compose --profile cdn up -d --build

# Full local stack (server + tracker-cdn + web-v1 + web-v2 + marketing)
docker compose --profile full up -d --build
```

Use the [Community installation guide](docs/deployment/community.md) for the local database API, Redis, reverse proxy, tracker configuration and backup procedures. The [release runbook](docs/deployment/dual-release.md) records the separate approval steps for hosted changes.

---

## 13. Contribution Instructions

Contributions are welcome via small, focused pull requests targeting `development`:

- Read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) before making changes.
- Follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- Browse [`good first issue`](https://github.com/heyshreee/Web-Pulse-Analytics/labels/good%20first%20issue) or [`.github/labels.yml`](.github/labels.yml) (see [docs/development/labels.md](docs/development/labels.md)).

---

## 14. Security Reporting

- **Private disclosure only:** Report vulnerabilities privately per [SECURITY.md](SECURITY.md) (never via public issues).
- **Controls & audit:** Dynamic Helmet CSP, isolated `trackingCors` vs allowlisted `apiCors`, `X-Requested-With` CSRF, revocable `user_sessions`, `assertSafeWebhookTarget` SSRF protection, CodeQL, Gitleaks, and `npm audit`. Full 16-area review in [docs/security/security-audit.md](docs/security/security-audit.md).

---

## 15. License

Licensed under the **MIT License**. See [LICENSE](LICENSE) for full terms.

---

## 16. Project Status & Production Domains

**Active Version:** `1.0.0` ([`VERSION`](VERSION)) · **Active Git Branches:** `main` (production) and `development` (integration); `beta` pre-configured in CI for V2 isolation.

| Surface | Package | Production Domain | Local Dev URL | Deployment Target |
| :--- | :--- | :--- | :--- | :--- |
| **Marketing Site** | `packages/marketing` (`webpulse-marketing`) | `https://webpulseanalytics.tech` | `http://localhost:5174` | Vercel (`web-pulse-analytics-marketting`) |
| **Stable V1 Console** | `packages/web-v1` (`webpulse-v1`) | `https://app.webpulseanalytics.tech` | `http://localhost:5173` | Vercel (`web-pulse-analytics`) |
| **Beta V2 Observatory** | `packages/web-v2` (`webpulse-v2`) | `https://beta.webpulseanalytics.tech` | `http://localhost:5175` | Vercel (`web-pulse-analytics-beta`) |
| **Backend API & WS** | `packages/server` (`@webpulse/server`) | `https://api.webpulseanalytics.tech` | `http://localhost:3000` | Persistent Node 22 Host / Docker |
| **Tracker CDN** | `packages/tracker` (`@webpulse/tracker`) | `https://cdn.webpulseanalytics.tech/tracker.js` | Docker `--profile cdn` (`:8080`) | Static Edge CDN |

### Documentation Directory

- **Architecture:** [Overview](docs/architecture/overview.md) · [Plans & Entitlements](docs/architecture/plans.md) · [Current-State Audit](docs/architecture/current-state.md) · [Migration Plan](docs/architecture/migration-plan.md) · [Rollback Runbook](docs/architecture/rollback.md)
- **Development:** [Getting Started](docs/development/getting-started.md) · [Branching Strategy](docs/development/branching-strategy.md) · [Labels & Hygiene](docs/development/labels.md) · [Troubleshooting](docs/development/troubleshooting.md)
- **Deployment:** [Deployment Guide](docs/deployment/deployment.md) · [Vercel Monorepo Guide](docs/deployment/vercel.md) · [GitHub Environments](docs/deployment/github-environments.md) · [Branch Protection](docs/deployment/branch-protection.md)
- **Database:** [Schema Reference](docs/database/schema.md) · [Migrations & Reconciliation](docs/database/migrations.md) · [RLS Policies](docs/database/rls-policies.md)
- **Tracking & API:** [Tracker SDK Guide](docs/tracking/sdk-guide.md) · [HTTP & Socket.IO API Reference](docs/tracking/api-reference.md)
- **Security:** [16-Area Security Audit](docs/security/security-audit.md) · [Security Policy](SECURITY.md)
- **Changelog:** [CHANGELOG.md](CHANGELOG.md)
