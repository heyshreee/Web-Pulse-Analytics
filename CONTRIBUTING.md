# Contributing to WebPulse Analytics

Thanks for contributing to WebPulse Analytics! This guide covers our <5 minute local setup, npm workspaces structure, credential requirements, quality checks, labels, and PR workflow.

- [Quickstart (<5 Minutes)](#quickstart-5-minutes)
- [Credential Requirements by Package](#credential-requirements-by-package)
- [Workspace Commands & Local Ports](#workspace-commands--local-ports)
- [Testing, Lint, Typecheck & Build](#testing-lint-typecheck--build)
- [Local Database Setup](#local-database-setup)
- [Branching & Pull Request Workflow](#branching--pull-request-workflow)
- [Labels & Issue Hygiene (Phase 7.5 / Issue #121)](#labels--issue-hygiene-phase-75--issue-121)
- [Dependencies & Dependabot Policy](#dependencies--dependabot-policy)
- [Commit Conventions, Privacy & Signing](#commit-conventions-privacy--signing)
- [Security-Sensitive Areas](#security-sensitive-areas)
- [Getting Help](#getting-help)

---

## Quickstart (<5 Minutes)

### Prerequisites

- **Node.js `>=20.0.0`** (**Node 22 LTS** used in CI and Docker)
- **npm `>=10.0.0`**
- **Git**

### 1. Clone and Install

Install all 8 workspaces (`packages/*` and `shared/*`) once from the repository root:

```bash
git clone https://github.com/heyshreee/Web-Pulse-Analytics.git
cd Web-Pulse-Analytics
npm install
```

> [!NOTE]
> Never install dependencies inside individual `packages/*` or `shared/*` subdirectories; the single root `package-lock.json` manages all workspaces.

### 2. Validate Environment Templates

```bash
node scripts/check-env.js --mode=example
```

If you only work on frontend UI or `@webpulse/tracker`, you do not need to create `.env` files with production secrets. If you want to run `@webpulse/server` locally, copy its template:

```bash
cp packages/server/.env.example packages/server/.env
```

### 3. Build `@webpulse/tracker` & Start Dev Servers

Build the tracker bundle once (required by `@webpulse/server`), then start only the packages you need:

```bash
# Build @webpulse/tracker SDK
npm --workspace=@webpulse/tracker run build

# Start Stable V1 Dashboard (http://localhost:5173)
npm run dev:v1

# Start Marketing Site (http://localhost:5174)
npm run dev:marketing

# Start Beta V2 Observatory (http://localhost:5175)
npm run dev:v2

# Start Express + Socket.IO API Server (http://localhost:3000)
npm run dev:server
```

---

## Credential Requirements by Package

- **No Production Secrets Needed for Frontend or Tracker Work:** Contributors working on `packages/web-v1`, `packages/web-v2`, `packages/marketing`, `@webpulse/tracker`, or `shared/*` do **not** need production Supabase, Google OAuth, Razorpay, Resend, Cloudinary, or Telegram credentials to run dev servers, lint, typecheck, run Vitest/`node --test`, or build Vite bundles.
- **When Backend Credentials Are Required (`packages/server`):**
  - `JWT_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_KEY` are required when booting `@webpulse/server` against live persistence (use a personal dev Supabase project or local `npx supabase start`; never use production keys).
  - Running `@webpulse/server` unit tests (`NODE_ENV=test`) works offline with safe mock/dummy env vars (see `.github/workflows/ci.yml`).
  - Optional third-party integrations require credentials only if exercising those specific flows:
    - **Google OAuth:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `VITE_GOOGLE_CLIENT_ID`
    - **Billing / Checkout (V1):** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `VITE_RAZORPAY_KEY_ID`
    - **Transactional Emails:** `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
    - **Avatar Uploads:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
    - **Telegram Alerts:** `TELEGRAM_BOT_TOKEN`

---

## Workspace Commands & Local Ports

| Workspace | Package Name | Local Dev Command | Port |
| :--- | :--- | :--- | :---: |
| `packages/web-v1` | `webpulse-v1` | `npm run dev:v1` | `5173` |
| `packages/marketing` | `webpulse-marketing` | `npm run dev:marketing` | `5174` |
| `packages/web-v2` | `webpulse-v2` | `npm run dev:v2` | `5175` |
| `packages/server` | `@webpulse/server` | `npm run dev:server` | `3000` |
| `packages/tracker` | `@webpulse/tracker` | `npm --workspace=@webpulse/tracker run build` | — |
| `shared/types` | `@webpulse/types` | — | — |
| `shared/constants` | `@webpulse/constants` | — | — |
| `shared/utilities` | `@webpulse/utilities` | — | — |

When editing `packages/tracker/src/`, rebuild with `npm --workspace=@webpulse/tracker run build` (or watch with `npx esbuild` / re-run build before testing `@webpulse/server`).

---

## Testing, Lint, Typecheck & Build

Run all relevant checks before opening a pull request (never skip failing checks):

```bash
# Repository-wide workspace, env template, syntax & migration checks
node scripts/verify-workspace.js
node scripts/check-env.js --mode=example
npm run check:syntax
npm run check:migrations

# Tracker SDK
npm --workspace=@webpulse/tracker run build
npm --workspace=@webpulse/tracker run lint
npm --workspace=@webpulse/tracker run typecheck
npm --workspace=@webpulse/tracker test

# Shared packages
npm --workspace=@webpulse/types run lint && npm --workspace=@webpulse/types run typecheck && npm --workspace=@webpulse/types test
npm --workspace=@webpulse/constants run lint && npm --workspace=@webpulse/constants run typecheck && npm --workspace=@webpulse/constants test
npm --workspace=@webpulse/utilities run lint && npm --workspace=@webpulse/utilities run typecheck && npm --workspace=@webpulse/utilities test

# Server (set NODE_ENV=test with dummy URLs when running offline)
npm --workspace=@webpulse/server run lint
npm --workspace=@webpulse/server run typecheck
npm --workspace=@webpulse/server test

# Frontends (run sequentially on memory-constrained machines)
npm --workspace=webpulse-v1 run lint && npm --workspace=webpulse-v1 run typecheck && npm --workspace=webpulse-v1 test && npm --workspace=webpulse-v1 run build
npm --workspace=webpulse-v2 run lint && npm --workspace=webpulse-v2 run typecheck && npm --workspace=webpulse-v2 test && npm --workspace=webpulse-v2 run build
npm --workspace=webpulse-marketing run lint && npm --workspace=webpulse-marketing run typecheck && npm --workspace=webpulse-marketing test && npm --workspace=webpulse-marketing run build
```

---

## Local Database Setup

1. Migrations live in [`supabase/migrations/`](supabase/migrations/) (`13` additive SQL files) and are **never** auto-executed by CI/CD or releases.
2. For a local Supabase Postgres 17 instance:
   ```bash
   npx supabase start
   ```
   Apply [`supabase/development_full_schema.sql`](supabase/development_full_schema.sql) for base tables + reconciled schema, and optionally seed canonical plans locally using [`supabase/seed.sql`](supabase/seed.sql) (**never** run `seed.sql` on production).
3. Any schema change requires a new timestamped forward-only migration with RLS enabled and policies defined in the same file. Never modify historical applied migrations (`20261001*`–`20261130*`). See [docs/database/migrations.md](docs/database/migrations.md) and [docs/database/rls-policies.md](docs/database/rls-policies.md).

---

## Branching & Pull Request Workflow

| Branch | Purpose | Status |
| :--- | :--- | :--- |
| `main` | Stable production release (`packages/web-v1`, `packages/marketing`, `packages/server`) | Active (protected; PRs only) |
| `development` | Active integration base for day-to-day PRs | Active |
| `beta` | Dedicated release track for `packages/web-v2` Beta Observatory | Planned / pre-configured in CI |

1. Branch from latest `development`:
   ```bash
   git checkout development
   git pull origin development
   git checkout -b feat/your-change
   ```
2. **Preserve V1 vs V2 isolation:** Never merge `packages/web-v1` and `packages/web-v2` source into each other.
3. Follow all engineering and design system guidelines in [AGENTS.md](AGENTS.md) and [DESIGN.md](DESIGN.md).
4. Open a Pull Request targeting `development` using [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md), linking the related issue (`Closes #<id>`) and pasting exact verification command outputs.
5. Never commit directly to `main`, never force-push shared history, and ensure the aggregate `CI` check in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) passes (see [docs/deployment/branch-protection.md](docs/deployment/branch-protection.md)).

---

## Labels & Issue Hygiene (Phase 7.5 / Issue #121)

Core repository labels defined in [`.github/labels.yml`](.github/labels.yml) (see [docs/development/labels.md](docs/development/labels.md) for full descriptions and triage rules):

- `good first issue` — Well-scoped starter tasks for newcomers
- `help wanted` — Extra community help needed
- `bug` — Defect or unexpected behavior
- `feature` — New capability or enhancement request
- `documentation` — Updates to `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, or `docs/`
- `security` — Security hardening or vulnerability fix
- `frontend` — Changes in `packages/web-v1`, `packages/web-v2`, or `packages/marketing`
- `backend` — Changes in `packages/server` or shared API contracts
- `tracker` — Changes in `@webpulse/tracker` or tracking ingestion
- `database` — Changes in `supabase/` schema, migrations, or RLS
- `breaking change` — Breaking API, SDK, or schema change

*(Workflow labels `enhancement`, `dependencies`, `ci`, `refactor`, `needs-triage`, `stale`, `pinned`, and `work-in-progress` are also maintained in `.github/labels.yml`.)*

---

## Dependencies & Dependabot Policy

- [`.github/dependabot.yml`](.github/dependabot.yml) targets root npm workspaces (`/`) and `github-actions` weekly, grouping minor/patch updates.
- **Major dependency upgrades are migrated deliberately, never auto-merged.** Every dependency update must pass `npm ci`, `verify-workspace.js`, lint, typecheck, tests, and Vite builds.

---

## Commit Conventions, Privacy & Signing

Use [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <summary>
```

Common types: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `security`.

- **Keep commit email private:** Use your GitHub `noreply` email (`git config user.email "<id>+<user>@users.noreply.github.com"`).
- **Commit signing:** SSH or GPG commit signing is encouraged (`git config commit.gpgsign true`). Never rewrite or rebase existing shared history.

---

## Security-Sensitive Areas

Changes touching any of the following require explicit review per [`.github/CODEOWNERS`](.github/CODEOWNERS):

- Auth, sessions, CSRF, CORS, rate limiters (`packages/server/src/middlewares/`, `auth.controller.js`, `utils/jwt.js`)
- Public tracking & browser SDK (`packages/tracker/`, `visitor.controller.js`, `routes/v1/track.routes.js`, `trackingCors.js`)
- Database schema, RLS & migrations (`supabase/`)
- CI/CD, Docker & environment validation (`.github/`, `scripts/`, `packages/server/Dockerfile`, `docker-compose.yml`, `.env.example`)

Never commit `.env*` secrets, real visitor PII, or CI bypasses (`|| true` / `continue-on-error: true`). Report security bugs privately per [SECURITY.md](SECURITY.md).

---

## Getting Help

- Local setup & troubleshooting: [docs/development/getting-started.md](docs/development/getting-started.md) · [docs/development/troubleshooting.md](docs/development/troubleshooting.md)
- Usage questions: [SUPPORT.md](SUPPORT.md)
- Code of conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- Security: [SECURITY.md](SECURITY.md)
