# WebPulse Status • Phase 0 implementation audit

**22 December 2026 · Local baseline · No feature code or SQL applied**

The repository has a usable Cloud organization model and separate API runtimes. Two gaps determine the design. The current health handlers cannot establish dependency readiness, and the primary database cannot be the sole store for a page reporting its own failure. See the [proposed architecture](ARCHITECTURE.md) for the two reporting paths and [OpenSpec roadmap](../../openspec/changes/archive/2026-12-22-add-webpulse-status/tasks.md) for phase boundaries.

## Evidence and scope

Read the root [AGENTS.md](../../AGENTS.md). A recursive search including hidden and ignored source directories found no nested instructions outside dependencies and Git metadata. Reviewed source, migrations, workflows and checked-in hosting configuration. No production endpoints, hosted database, live configuration, secrets or customer records were inspected.

| Git checkpoint | Observation |
| --- | --- |
| Starting checkout | Clean `codex/docs-library` at `d951e99d1b33750ef2d726936b374b66110d1780`, matching its remote |
| Remote development | `5f161991a829ced595205ec5052348e9fe9d130a` after fetch and remote head comparison |
| Local development | `de3c7dd33f3d5bf5930b11ea955f73619b2f99c2` was 0 ahead, 57 behind. Fast-forwarded to the verified head. The initial checkout and that head had identical trees. |
| Audit branch | Created `feature/webpulse-status` at the verified development commit. No commit, push or merge to a shared branch. |
| Remote main | `02b9909272e6eafeea592a9e4e68992b157fa68e` at inspection. A Git ref alone cannot establish the deployed revision. |

## Integration map

| Area | Observed contract and consequence |
| --- | --- |
| Workspaces | [Root manifest](../../package.json) discovers packages and shared libraries by wildcard. [Workspace verification](../../scripts/verify-workspace.js) enumerates eight packages and validates root script references. Both [server](../../packages/server/Dockerfile) and [frontend](../../docker/frontend.Dockerfile) Dockerfiles enumerate manifests. Recheck these lists, lockfile and CI as each new package lands. |
| Stable and Beta | Each has its own `src/App.jsx`, `src/pages/Settings.jsx`, `src/utils/api.js` and Cloud organization UI. [V1](../../packages/web-v1/src/components/Organizations.jsx) also loads projects. [V2](../../packages/web-v2/src/components/settings/Organizations.jsx) loads organizations and its client sends `X-WebPulse-App: v2_beta`. Both clients set `X-Requested-With`. Keep the separate routes, clients, auth shells and Beta entitlement checks. |
| Marketing and tracker | [Marketing hosting](../../packages/marketing/vercel.json) covers CDN script delivery. Preserve the zero-dependency `packages/tracker`, script URL, IDs, auto site selection, queue and beacon contract, both tracking prefixes and non-credentialed tracking CORS. Status cannot depend on visitor counts. |
| Contracts | `shared/types` contains the Cloud organization types and RPC declarations. `shared/constants/src/plans.js` has Nano, Lite, Pro, Max and Enterprise. No approved Status interval or page limits found. `shared/utilities` is for pure helpers. |
| HTTP | [App](../../packages/server/src/app.js) handles raw payment webhook bytes, Helmet, CSRF, origin checks, the 100 KB JSON limit, tracker text parsing and centralized errors. [v1 router](../../packages/server/src/routes/v1/index.js) repeats CSRF checks and gates organizations on Cloud. Existing [origin policy](../../packages/server/src/config/origins.js) restricts credentialed requests. A public status host needs its own narrow server-side delivery path. |
| Runtime | [Persistent entry](../../packages/server/src/server.js) creates Express and Socket.IO, configures its adapter and owns listener, shutdown and optional inline cleanup. [Functions entry](../../packages/server/api/index.js) requires explicit runtime selection. [Runtime validation](../../packages/server/src/config/runtime.js) requires matching tier, explicit origins, distributed sockets, shared limits and external cleanup for Functions. Neither entry should schedule probes. |
| Health | [Health response](../../packages/server/src/utils/ApiResponse.js) and [tests](../../packages/server/tests/health.test.js) cover `/health` and `/api/v1/health`. Both report process uptime and time. Compose uses the first path. Keep both stable and add restricted readiness separately. No current Status module or monitoring workspaces found. |

## Identity and database findings

1. [Authentication](../../packages/server/src/middlewares/auth.js) prioritizes explicit authorization over cookies, checks JWT session purpose, consults the [session store](../../packages/server/src/services/session.service.js), reads the current user and resolves entitlements. A session dependency failure can return 503. Reuse that path. The optional Cloud platform admin flag and an organization admin role are different authorities.
2. [Organization routes](../../packages/server/src/routes/v1/organizations.routes.js) use dashboard IP throttling, authentication, plan limits, surface access and private no-store responses. The actor comes from the session. [Project authorization](../../packages/server/src/utils/projectAuth.js) and [socket joins](../../packages/server/src/socket/visitorSocket.js) use project ownership or active project membership. Attaching a project to an organization does not delegate analytics access.
3. [Cloud organization migration](../../supabase/migrations/20261220180000_cloud_organizations.sql) defines `organizations.owner_id`, `organization_members` with pending/active status and owner/admin/member/viewer roles, and `organization_projects`. The management RPC locks the organization before rechecking membership. Organization deletion and account cascades matter for publication withdrawal and queued work.
4. [Cloud bootstrap](../../supabase/development_full_schema.sql) includes those objects. [Community bootstrap](../../supabase/community_core_schema.sql) does not. [Local config](../../supabase/config.toml) exposes public and graphql_public on PostgreSQL 17. Follow the public table prefix convention with explicit grants and RLS. The [server client](../../packages/server/src/config/supabase.js) uses a privileged role. As the [RLS guide](../database/rls-policies.md) explains, custom session identity is not supplied by Supabase Auth. Server checks and atomic authorization inside writes are essential.
5. The [migration guide](../database/migrations.md) lists 15 files while static verification found 29. The upgrade list in [the disposable database harness](../../scripts/test-phase35-postgres.mjs) ends with session revocation before the organization migration. Extend that path before testing Status dependencies. A static pass cannot establish fresh/upgrade equivalence or hosted schema state.

## Delivery and security review

- [CI](../../.github/workflows/ci.yml) runs Node 24, as required by the root manifest and used by container builds. The repository guide mentions Node 20/22 and some deploy jobs still select 22. Reconcile the runtime before release. The local baseline used Node 24.
- CI covers workspace gates, both server modes, PostgreSQL, Redis, Socket.IO fanout, Compose and isolated acceptance. [Security](../../.github/workflows/security.yml) covers production dependency audit and Gitleaks. [Dependency review](../../.github/workflows/dependency-review.yml) and [CodeQL](../../.github/workflows/codeql.yml) are separate checks.
- The [orchestrator](../../.github/workflows/deploy.yml) declares push triggers on development, beta and main and supports dispatch. Its dry-run fallback is false. **Keep external holds in place.** Workflow files cannot verify remote hold state. Preserve webpulse-api, webpulse-site, webpulse-v1 and webpulse-beta and all legacy projects. The [release workflow](../../.github/workflows/release.yml) leaves database migration separate.
- [Webhook delivery](../../packages/server/src/services/webhook.service.js) checks DNS and uses manual redirects. The checked address is not passed to the transport as a pinned destination. [Origin verification](../../packages/server/src/utils/origin.js) includes DNS TXT and file proofs. For Status require independent authorization, a bounded address-pinned transport and network egress controls before enabling external probes. This is a design requirement based on source inspection. No live security probes were made.

## Local regression baseline

Used a clean local clone of the exact development SHA, `npm ci --prefer-offline --no-audit`, Node 24.19.0 and npm 12.0.2 on Windows. No local environment files were copied. Test commands used dummy credentials, loopback URLs, test mode and billing held. Builds ran outside test mode. Root workspace commands ran sequentially.

| Check | Observed result |
| --- | --- |
| `node scripts/verify-workspace.js`, `node scripts/check-env.js --mode=example`, `node scripts/check-workspace-css.mjs` | Passed for eight workspaces, 49 documented environment names and all three frontend CSS checks |
| `npm run check:syntax`, `npm run check:migrations`, tracker workspace build | Passed for 92 server files, 29 static migration checks and SDK build |
| `npm run lint`, `npm run typecheck` | Passed. Shared types ran its structural fallback because a workspace TypeScript compiler was absent. |
| `npm test` with Cloud off | 280 passed. Marketing 41, server 137, tracker 21, V1 31, V2 23, constants 6, types 4 and utilities 17 |
| Server workspace test with Cloud on | 137 passed again under the second environment. These are repeat executions of the server suite. |
| `npm run build`, `scripts/check-bundle-size.mjs` | Passed. Vite warned about chunks above 500 kB in V1 and V2. Repository budgets passed for V1 (54 chunks), V2 (51) and marketing (64). |
| `scripts/browser-smoke.mjs` in headless Chrome at 390 and 1280 px | Passed V1 and V2 login, marketing pricing, docs index, deployment and quick-start anchors, and marketing tracker response assertions. The first pricing run logged refused local metadata requests. Rerunning marketing with the actual Express app on a temporary loopback port returned 200 for metadata and passed without those errors. |

**Unverified** — Authenticated browser journeys, live infrastructure, production health or latency, remote checks, actual holds, hosted migration history, database permissions and failover. Docker and PostgreSQL tools were absent from PATH. No isolated SQL or distributed acceptance rehearsal was performed. No Status functionality exists to test in this milestone.

## Phase exit

The audit and architecture are ready for review. No runtime files, migrations, billing, tracking, deployment configuration or DNS records changed. The [architecture gates](ARCHITECTURE.md#verification-and-release-gates) identify evidence required before enabling any later capability. The first implementation prerequisite is an isolated PostgreSQL 17 fixture that exercises Cloud organization membership on both fresh and upgrade paths.
