# Branching Strategy & Promotion Lifecycle

This document defines the formal branching model, pull request governance, and deployment promotion paths for **WebPulse Analytics**.

---

## 1. Branch Topology

WebPulse Analytics uses `main` (production) and `development` (active integration base), with `beta` pre-configured in CI/CD workflows for dedicated V2 Beta isolation:

```mermaid
flowchart TD
    feat["Feature / Fix Branch<br/>(feat/*, fix/*)"] -->|Pull Request + Required CI| dev["development<br/>(Integration & Preview)"]
    dev -->|Promote V2 Changes via PR| beta["beta<br/>(V2 Beta Track - Pre-configured)"]
    dev -->|Production Release PR + Approval| main["main<br/>(Default Branch & Stable Production)"]
    main -->|Urgent Patch| hotfix["hotfix/*"]
    hotfix -->|PR + Approval| main
    hotfix -->|Back-merge| dev
```

### Core Branches

| Branch | GitHub Environment | Protection Level | Default? | Purpose & Deployment Target |
| :--- | :--- | :--- | :---: | :--- |
| **`main`** | `production` | Protected + Required Review | **Yes** | Repository default branch and source of truth for stable production (`https://app.webpulseanalytics.tech`, `https://webpulseanalytics.tech`, `https://api.webpulseanalytics.tech`). |
| **`development`** | `development` | Protected | No | Active integration branch for day-to-day work; triggers preview builds in the `development` environment. |
| **`beta`** | `beta` | Protected | No | Planned/pre-configured release track for `packages/web-v2` Beta Dashboard (`https://beta.webpulseanalytics.tech`). |

> [!NOTE]
> **Branch Topology vs Monorepo Packages:**
> - Active branches on origin are **`main`** and **`development`**.
> - `beta` is pre-configured in `.github/workflows/` (`deploy.yml`, `deploy-v2.yml`, `security.yml`, `codeql.yml`, `dependency-review.yml`) for future isolation of `packages/web-v2`.
> - There are **no separate `v1` or `v2` git branches**. V1 (`packages/web-v1`) and V2 (`packages/web-v2`) are independent workspace packages coexisting in the monorepo.

> [!IMPORTANT]
> **No Separate Production Branch**: `main` serves directly as the production deployment branch. Do not create a separate `production` branch and do not rename `main`.

---

## 2. Feature Development Workflow

1. **Branch Creation:**
   Always branch from the latest `development`:
   ```bash
   git checkout development
   git pull origin development
   git checkout -b feat/your-feature-name
   ```
2. **Local Validation:**
   Before opening a pull request, run the workspace verification gates:
   ```bash
   node scripts/verify-workspace.js
   node scripts/check-env.js --mode=example
   npm run check:syntax
   npm run check:migrations
   npm --workspace=@webpulse/tracker run build
   npm run lint
   npm run typecheck
   npm run test
   npm run build
   ```
3. **Pull Request to `development`:**
   - All day-to-day PRs target `development`.
   - Required checks in [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) (`CI` aggregate job) plus security workflows (`security.yml`, `codeql.yml`, `dependency-review.yml`) must pass.
4. **Merge:**
   - Merge via squash or rebase merge once reviews and checks pass.
   - Merging to `development` triggers preview builds via `.github/workflows/deploy.yml` in the `development` environment.

---

## 3. Beta Promotion Path (`packages/web-v2`)

When `packages/web-v2` enhancements are promoted to the `beta` track (once `beta` branch is active):

1. Open a Pull Request from `development` to `beta` (`release(beta): sync V2 dashboard enhancements`).
2. Verify any database schema dependencies in `supabase/migrations/` are reviewed and applied separately.
3. Merging into `beta` triggers `deploy.yml` -> `deploy-v2.yml` targeting the `beta` environment (`https://beta.webpulseanalytics.tech`).
4. **Safety Guarantee:** `deploy.yml` strictly skips `packages/marketing`, `packages/web-v1`, and `packages/server` on `beta`, and `deploy-v2.yml` rejects `production` targets.

---

## 4. Production Promotion Path

Stable releases promote from `development` to `main`:

1. **Pre-requisite Verification:**
   - [ ] All CI (`CI`), Security (`security.yml`), and CodeQL (`codeql.yml`) checks pass on `development`.
   - [ ] Any pending migrations under `supabase/migrations/` (currently 13 files) are reviewed, tested in staging, and manually applied before deploying code that requires them (see [Database Migrations](../database/migrations.md)).
   - [ ] `packages/web-v1`, `packages/marketing`, `packages/tracker`, and `packages/server` are verified.
2. **Open Production PR:**
   - Pull request: `development` → `main` (`release(prod): vX.Y.Z promotion`).
3. **Mandatory Approvals & Deployment:**
   - Require maintainer review and `production` GitHub Environment approval.
   - Merging into `main` triggers `deploy.yml` (`ENV="production"`) -> `deploy-marketing.yml`, `deploy-v1.yml`, and `deploy-backend.yml`.
4. **Release Tagging:**
   ```bash
   git checkout main
   git pull origin main
   git tag -a v1.0.0 -m "Release v1.0.0"
   git push origin v1.0.0
   ```
   Pushing a `v*.*.*` tag triggers `.github/workflows/release.yml` to build frontend and tracker archives and create a draft GitHub Release.

---

## 5. Hotfix Workflow

1. Branch from `main`:
   ```bash
   git checkout main
   git pull origin main
   git checkout -b hotfix/critical-fix
   ```
2. Open a PR targeting `main`.
3. After merge and verification, back-merge into `development`:
   ```bash
   git checkout development
   git pull origin development
   git merge --no-ff hotfix/critical-fix
   git push origin development
   ```

---

## 6. Branch Protection Governance

For the ready-to-import GitHub Ruleset JSON and step-by-step UI setup for `main`, see [Branch Protection Guide](../deployment/branch-protection.md).
