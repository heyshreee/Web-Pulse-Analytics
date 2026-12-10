# Repository Labels and Issue Hygiene

This document defines the issue and pull request labeling taxonomy (synced with [`.github/labels.yml`](../../.github/labels.yml)), triage lifecycle, and title conventions for `heyshreee/Web-Pulse-Analytics`.

---

## 1. Label Taxonomy

### Core Contributor & Package Labels (Phase 7.5 Standard — Ref: Issue #121)

These 11 core labels are standard across issue templates, triage, and PR categorization:

| Label | Color | Description | When to Use |
| :--- | :--- | :--- | :--- |
| `good first issue` | `#7057ff` | Good for newcomers | Well-scoped starter tasks with clear acceptance criteria |
| `help wanted` | `#008672` | Extra attention or community help is needed | Complex investigations or community contributions needed |
| `bug` | `#d73a4a` | Something isn't working as intended | Defects, unhandled exceptions, incorrect calculations, UI errors |
| `feature` | `#a2eeef` | New feature or enhancement request | New analytics features, dashboard views, or tracker capabilities |
| `documentation` | `#0075ca` | Improvements or additions to documentation | `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `docs/*`, JSDoc |
| `security` | `#b60205` | Security hardening or vulnerability fix | Auth fixes, CSRF/CORS tightening, rate limiting, dependency CVEs |
| `frontend` | `#1d76db` | Changes affecting `web-v1`, `web-v2`, or `marketing` packages | Any work in `packages/web-v1`, `packages/web-v2`, or `packages/marketing` |
| `backend` | `#5319e7` | Changes affecting `packages/server` or shared API contracts | Express API, controllers, middlewares, Socket.IO, webhooks |
| `tracker` | `#fbca04` | Changes affecting `@webpulse/tracker` SDK or event ingestion | `packages/tracker`, `/api/v1/track/*`, `/api/track/*`, CDN script |
| `database` | `#0e8a16` | Supabase schema, migrations, or RLS policies | `supabase/migrations/`, `supabase/seed.sql`, `supabase/config.toml`, RLS |
| `breaking change` | `#b60205` | Introduces breaking API, SDK, or schema changes | Contract changes requiring major version bump or migration window |

### Additional Workflow & Triage Labels

Defined in [`.github/labels.yml`](../../.github/labels.yml) and referenced by `.github/workflows/stale.yml` and `.github/dependabot.yml`:

| Label | Color | Description |
| :--- | :--- | :--- |
| `enhancement` | `#84b6eb` | Improvement to an existing capability |
| `dependencies` | `#0366d6` | Pull requests that update a dependency file |
| `ci` | `#e99695` | CI/CD workflows, Docker, and automation scripts |
| `refactor` | `#cfd3d7` | Code refactoring without behavior changes |
| `needs-triage` | `#ededed` | Awaiting maintainer review |
| `stale` | `#cccccc` | Inactive issue or pull request marked by stale workflow |
| `pinned` | `#fef2c0` | Keep open; exempt from automated stale closure |
| `work-in-progress` | `#d4c5f9` | Active work in progress; exempt from stale closure |

> [!NOTE]
> Sync `.github/labels.yml` with GitHub repository labels so `.github/ISSUE_TEMPLATE/feature_request.yml` (`feature`, `needs-triage`), `.github/ISSUE_TEMPLATE/docs_improvement.yml` (`documentation`, `needs-triage`), and `.github/workflows/stale.yml` (`security`, `good first issue`, `help wanted`, `breaking change`, `pinned`, `work-in-progress`, `stale`) resolve cleanly (see Issue #121).

---

## 2. Issue Title Guidelines

Issue titles should be concise, specific, and scoped to the affected workspace package or domain:

```text
[<area>]: <imperative summary of defect or feature>
```

Valid area prefixes:
- `[web-v1]` — `packages/web-v1` (Stable V1 dashboard)
- `[web-v2]` — `packages/web-v2` (Beta V2 observatory)
- `[marketing]` — `packages/marketing` (Marketing & docs website)
- `[server]` — `packages/server` (Express API, controllers, Socket.IO)
- `[tracker]` — `packages/tracker` (Browser SDK & script renderer)
- `[shared]` — `shared/types`, `shared/constants`, `shared/utilities`
- `[database]` — `supabase/` migrations, RLS policies, seed
- `[ci]` — `.github/`, `scripts/`, Docker
- `[docs]` — `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `docs/`

### Examples

| Bad Title | Good Title | Reason |
| :--- | :--- | :--- |
| `bug` | `[server]: return 400 INVALID_TRACKING_ID when trackingId fails validation` | Specifies workspace, condition, and expected behavior |
| `dashboard broken` | `[web-v1]: date range selector fails on undefined preset` | Identifies package and failure mode |
| `tracker issue` | `[tracker]: preserve window.tracker.q Arguments replay before init` | Clear SDK contract expectation |
| `update docs` | `[docs]: document Vercel Root Directory workspace install command` | Exact scope and target doc |

---

## 3. Issue Triage Lifecycle

1. **Submission:** Open an issue using `.github/ISSUE_TEMPLATE/` (`bug_report.yml`, `feature_request.yml`, `docs_improvement.yml`; security issues go privately via [SECURITY.md](../../SECURITY.md)).
2. **Review:** Maintainer verifies reproduction steps, workspace impact, and classification.
3. **Categorization:** Apply core type/area labels (`bug`/`feature`/`documentation`/`security` + `frontend`/`backend`/`tracker`/`database`), attach `good first issue` or `help wanted` where appropriate, and remove `needs-triage`.
4. **Resolution:** Link issues in PRs (`Closes #<id>`). Merging to `development` resolves the tracking issue.

> [!NOTE]
> Never rewrite titles or descriptions of historical closed issues or PRs; apply these standards consistently going forward.
