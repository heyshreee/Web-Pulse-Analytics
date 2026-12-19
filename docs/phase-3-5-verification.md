# WebPulse Phase 3.5 verification

Local working tree on `feat/dual-deployment-phase1-config` at `de3c7dd`, 18 December 2026. The preceding work and `wip-dual-deployment-full` stash were retained. No commit, push, merge, deployment, Vercel change, hosted database operation or live payment was performed.

**Decision — hold Phase 4 for owner review.** The local database and server checks below cover the correction phase. Checkout still has no connection to the new settlement function. Production billing remains disabled. No release approval is implied.

## Findings and disposition

| Requirement | Result | Root cause and correction | Evidence |
| --- | --- | --- | --- |
| 1. Billing hold | VERIFIED | SDK construction and router authorization used Cloud ownership alone. Both now require enabled billing for provider calls and mutations. Only Cloud plan listings and local history remain readable during a hold. Verification, order creation, downgrade, provider receipt and receipt email return 503 `BILLING_DISABLED`. Community payment operations return the same code. The separate Community plan catalog stays unavailable with 403. | Held Cloud with dummy Razorpay keys had a null client, zero observed HTTPS calls, unchanged plan and readable paid history. Isolated test billing still accepts Nano and Free and rejects Max as a downgrade. |
| 1. Promotions | VERIFIED | Promotion capability was only advertised. The router now checks promotion inputs and paths separately. The hold overrides both switches. | Coupon and offer inputs were blocked before order creation with billing enabled and promotions disabled. No new promotion endpoint was added. |
| 2. Community schema contract | VERIFIED | A reduced schema omitted fields, relationships, policies, triggers and RPCs. Auth, OTP, OAuth, team acceptance, origin resolution and tracking also assumed plan columns. The independent bootstrap and conditional projections remove those dependencies. | All 24 core tables installed without a commercial catalog. The live column contract, constraints, writes, join and RPC tests passed. See the matrices below. |
| 2. End-to-end third-party integrations | PARTIALLY VERIFIED | Database and controller contracts were tested locally. Delivery and identity services were substituted at their boundaries. | No external inbox, Google consent, Telegram, Cloudinary, DNS zone or webhook destination was used. |
| 3. PostgreSQL | VERIFIED | In-memory locks and rollbacks alone could not establish transaction behavior. A new runner initializes its own password-protected loopback cluster and separate Community, Cloud and upgrade databases. | PostgreSQL 17.12 executed the SQL and concurrent calls. The upgrade retained an existing Lite account, session, project and 37 usage units. |
| 4. Atomic projects | VERIFIED | Missing RPCs allowed count-then-insert and partial child writes. Both editions require the RPC. Errors and malformed successes return 503 `PROJECT_CREATION_UNAVAILABLE`. Cloud enforces quota even when passed false. Alias collisions now abort the transaction. | HTTP fixture failures produced no insert. Database races, deletion, collisions with a deliberately failing final origin constraint, and the project 501 test are detailed below. |
| 5. Origins and redirects | VERIFIED | Non-preview environments implicitly trusted the platform list. Only Cloud inherits it. Community uses exact configured origins and development-only loopbacks. OAuth code redirects are bound to trusted origins and reset links use the installation dashboard. | Community CORS rejected official, lookalike and null origins. Cloud canonical tests passed. The reset URL and a rejected foreign OAuth callback were checked through HTTP. |
| 5. Socket.IO transport | PARTIALLY VERIFIED | Express, Socket.IO CORS and upgrade checks use the same origin validator. | Validator, session and project room authorization tests passed. No live distributed WebSocket handshake or Redis adapter run. |
| 6. Deployment ownership | VERIFIED | Production tiers and live payment keys were conflated with ownership. The server checks an explicit managed flag, exact official DNS suffixes, Vercel production alias and the parsed official Supabase hostname. | Independent Node and Vercel production, official URLs and database, missing or false mode, invalid tiers and flags, wildcard and lookalike inputs tested offline. |
| 7. Account responses | VERIFIED | Profile, avatar, preferences and session-list queries selected whole records. Explicit projections and a second public profile allowlist prevent accidental exposure. Linked accounts return only display fields. | Regression fixtures deliberately return full sensitive rows. The profile and session omit password, OTP, reset, integration, administrator and raw override fields. Attempts to write role and custom limits through the profile endpoint did not change entitlements. |
| 8. Entitlements | VERIFIED | SQL and JavaScript disagreed on custom limits and Enterprise defaults. Usage, sessions, feature and surface checks, teams, origins, API throttles and collector controls now use resolved policy. Ingestion reads owner authority. | Five plan rows matched the catalog for projects, origins, seats, monthly events and retention. Enterprise returned 500. SQL overrides, stale project plan, owner rate and quota, features, session and dashboard responses were exercised. No price or quota change. |
| 9. Retention and events | VERIFIED | Legacy RPC and per-process fallbacks could silently bypass errors. Rejected events could retain a dedup key. Separate raw inserts could fail after usage was charged. One database call now commits the hit, session, raw record, usage, dedup key, daily rollup and counter together. | All three databases passed retries, concurrent raw writes, exact totals, per-edition cleanup and usage preservation. The server rejects accounting or cleanup failures without writing through a fallback. |
| 10. Payment transaction readiness | VERIFIED | The prior function trusted caller values and lacked an order lock and redemption limits. The new signature requires currency and capture status. Locked quotes, immutable terms, unique settlement and payment IDs, discount validation and locked coupon or offer rows protect settlement. | Fresh and upgraded Cloud passed the payment cases below. The function validates server-supplied capture evidence, it cannot authenticate a provider on its own. |
| 10. Live provider processing | NOT TESTED | Explicitly excluded from Phase 3.5. | No real credentials or payment requests. |
| 11. Repository checks and test review | VERIFIED | Several fixtures used legacy RPC names, returned the old cleanup shape or implicitly selected the wrong edition. | The pre-existing simulated concurrency cases remain. Quota error assertions now require the specific code. Fail-closed tests assert no fallback writes. Original positive downgrade checks run separately from hold checks. |

## Database compatibility matrices

The audit covered literal table and RPC calls, the session table constant, dynamic visitor query scopes, conditional projections, mutation objects, conflict targets and the nested page-view visitor relationship. The durable field list is in `scripts/test-phase35-postgres.mjs` under `columns`. It is checked with SQL against each installed catalog. A column check establishes query compatibility only. It does not exercise every PostgREST route.

### Community

| Surface and tables | Contract exercised or reconciled | Result |
| --- | --- | --- |
| `users`, `user_sessions` | Email, password hash, OTP digest and expiry, verification, Google ID, profile and notification fields, linked accounts, token ID, purpose, user agent, IP, expiry, revocation and last seen. No plan field required. | VERIFIED |
| `projects`, `project_settings` | Owner, tracking ID, name, target, allowed origins, environment, description, active, pinned, timezone, notifications, sharing and archive state. Unique settings row with tracking, anonymization, DNT, timeout, nullable retention and timestamps. | VERIFIED |
| `project_members`, `project_invitations` | Unique project and user membership, role and status checks, unique invitation token hash, email, inviter, expiry and response timestamp. Acceptance respects the owner policy. | VERIFIED |
| `project_origins`, `project_tracking_ids` | Unique project and origin, DNS timestamps and enforcement, proof state and token, one active primary alias, legacy and revoked states, actor IDs. Executed DNS observation, regeneration and revocation functions. | VERIFIED |
| `visitors`, `sessions`, `page_views`, `events` | Visitor hash, device, browser, OS, referrer, geography, timestamps and project-scoped session identity. Session and visitor references, timing, attribution, URLs, event name, category, path and properties. The page-view visitor foreign key supports the nested query. | VERIFIED |
| `counters`, `analytics_daily`, `ingested_events`, `usages` | Counter key, unique daily aggregate, unique project and event ID, unique project and month, usage and view counts. Executed counter increment, quota, transactional ingestion and cleanup RPCs. | VERIFIED |
| `api_keys`, `webhooks`, `webhook_deliveries` | Key prefix, hash, expiry and revocation with no unsupplied mandatory user ID. Webhook owner, project, event list, secret fields, retries and delivery status. | VERIFIED |
| `shared_reports`, `activity_logs`, `audit_logs`, `notifications`, `alpha_feature_usage` | Snapshot writer and reader now agree on `snapshot_data`, token response and range. Log resource, session, agent, metadata, target, notification state and feature usage match the server. | VERIFIED |
| Permissions and triggers | All 24 tables have RLS and explicit service policies. User, project, settings, origin and webhook updates maintain timestamps. Direct role reads failed, including zero visible user rows with temporary read grants. | VERIFIED |

### Cloud

| Surface | Evidence | Result |
| --- | --- | --- |
| All 24 common tables | Same live field inventory and core write tests on fresh and upgraded schemas. The users projection adds `plan` and `custom_limits`. Project plan is ignored. | VERIFIED |
| `plans`, `payments` | Canonical numeric ceilings, INR quote pricing, paid ledger fields and provider identifiers. The API reads Cloud history locally. | VERIFIED |
| `payment_orders`, `coupons`, `coupon_redemptions`, `admin_offers` | Order mutation trigger, settlement index, coupon counters, limits, offer eligibility and redemption checked in real transactions. | VERIFIED |
| Privileged functions | Browser roles denied project creation and private reads. Function privileges checked for project creation, quota, recording, cleanup, tracking rotation and revocation, DNS, counter, override and settlement functions. Service role created the initial projects and incremented counters. | VERIFIED |
| Other Cloud-only tables | `profiles`, `alerts`, `alert_events`, `scheduled_reports` and `custom_dashboards` installed. No current backend query required them in Community. | NOT TESTED for separate feature workflows |

## Execution evidence

- Each Cloud database used ten concurrent calls for one remaining Nano slot. Each run produced exactly one success, nine `PROJECT_LIMIT_REACHED` responses, and a successful simultaneous creation for another owner. Deleting the winner allowed a replacement. The separate HTTP fixture also ran ten requests at two of three Lite projects.
- A constraint failure at the final origin insert left the counts of projects, owner memberships, counters, settings, tracking IDs and origins unchanged in every database. Community created another project after 500 seed rows.
- In every database ten identical event IDs charged one unit and returned nine duplicates. A rejected Cloud ID was accepted after increasing the ceiling. The raw-hit tests forced a failed event insert, retried the same ID and added ten distinct hits. Each database ended that case with 11 page views, one custom event, one session, 12 dedup keys, 12 usage units and a lifetime counter of 12.
- Community preserved all raw rows while retention was unset. With 14 days configured, the 20-day rows expired while one-day and ten-day views survived. Cloud applied a 14-day owner override and then a seven-day Nano ceiling. Both paths preserved usage.
- Payment tests rejected missing or modified orders, wrong user, plan, amount, gross, discount, currency, noncaptured evidence, cancelled orders and conflicting payment IDs. Ten identical settlement calls produced one change and nine idempotent results. One buyer could not redeem twice. Two buyers raced for the last coupon use and only one succeeded. Wrong-owner, expired and reused offers failed. A forced final write failure rolled back the payment and redemption.
- Community HTTP tests used a local SQL query adapter for registration, unverified login denial, email verification, OTP replay denial, login, session lookup, logout, recovery, reset replay denial, old-session revocation, new-password login and first and repeat Google sign-in. The adapter executed actual PostgreSQL reads and writes. Email and Google responses were fixtures. Missing email configuration returned 503 before registration.

## Automated checks

Node 24.19.0 and npm 12.0.2 on Windows with `NODE_ENV=test` and dummy settings. No checks were skipped or suppressed.

| Layer | Result | Counts and scope |
| --- | --- | --- |
| Server unit and component tests | VERIFIED | 48 passed. Includes policy, config, utility, service and provider-boundary tests with stubs. |
| Server mocked and local integration tests | VERIFIED | 72 passed. Includes Express, middleware, socket authorization, tracker, plan fixtures and simulated transactions. The two original Phase 3 database tests belong here. |
| Shared unit and contract tests | VERIFIED | Constants 6/6 and types 4/4. |
| Real disposable PostgreSQL | VERIFIED | 31/31 reported by Node, including one parent and 30 subtests. Includes the HTTP test with a SQL adapter. No hosted instance or in-memory database engine. |
| Workspace and environment | VERIFIED | `node scripts/verify-workspace.js` checked eight workspaces and 30 root scripts. `node scripts/check-env.js --mode=example` checked 49 variable names. |
| Syntax and migrations | VERIFIED | `npm run check:syntax` checked 88 server files. `npm run check:migrations` statically validated 20 migrations. SQL runtime coverage is separate. |
| Workspace gates | VERIFIED | Server lint, typecheck, test and build passed. Server initialization found 131 routes. Constants and types lint, typecheck and test passed. Neither shared package defines a build script. Additional standalone TypeScript 5 no-emit checks passed for the types project and constants declarations. |
| Tracker and Git | VERIFIED | `npm --workspace=@webpulse/tracker run build` produced the SDK. `git diff --check` passed. Branch and stash rechecked. |

The server runner reported 120/120. The 48/72 subdivision classifies whole tests by their principal boundary. The component group consists of DNS, geo, lazy loading, plans, purchase verification, reconciliation, runtime, shared limits and Vercel suites, plus eight deployment config cases, eight security cases, four tracking ID cases, one Community policy case and one tracking rate case. All other server tests are in the integration group. The SQL suite runs separately.

## Reproduction and limitations

Run `node scripts/test-phase35-postgres.mjs` with `PG_BIN` pointing to PostgreSQL binaries and `pg` discoverable by Node. The runner generates a temporary password, chooses a loopback port and creates its own cluster. It accepts no database URL. This run used `pg@8.23.1` and `@embedded-postgres/windows-x64@17.12.0-beta.19` from a temporary tools directory outside the repository. The database roles and minimal Supabase Auth schema were created locally. The previous Cloud bootstrap prefix matched the checked-out revision. The upgrade applied `20261218000003` then `20261218000004` to that baseline. Earlier migrations were not individually replayed against an empty database.

- **NOT TESTED** — Hosted Supabase defaults, a full PostgREST deployment, production data distributions, actual provider delivery, paid checkout, Vercel runtime and deployment aliases. No production audit was attempted. The new paid-order unique index will require review of any historical duplicate settled order IDs before a future rollout.
- **PARTIALLY VERIFIED** — PostgreSQL and HTTP were both exercised. The HTTP registration path used a local query adapter. The ten-way project races used independent database clients. The ten-way Express fixture used simulated transactions. No claim is made about full-stack network concurrency.
- **BLOCKED** — Automatic approval review blocked a recursive cleanup command for the first stopped test cluster under `%TEMP%\webpulse-pg-oGg4kt`. That initial directory remains outside the workspace. The final runner stopped and removed its own clusters. No PostgreSQL process remained.
- **Decisions to review** — Independent production requires explicit HTTPS frontend and backend URLs. `WP_MANAGED=true` identifies official installations even without an official hostname. Production never enables billing and development billing accepts only test keys. Both gates are off in the templates. Overrides accept recognized integer limit names and booleans under `features` and `access` from the trusted user row. Community retention is opt-in and can be cleared with null. Collector session identifiers are hashed with the project ID to avoid cross-project conflicts. Previously active analytics sessions can appear as new sessions on first use after the change. Authentication session IDs are unchanged.
- **Ordering** — Both schemas must supply the required RPCs before running the changed server. The server deliberately fails closed if they are missing. No migration has been run outside the disposable cluster.

## File manifest

The following paths were edited or created during Phase 3.5, relative to the repository root. Some already had local edits at the start.

- `.env.example`
- `docs/phase-3-5-verification.md`
- `packages/server/.env.example`
- `packages/server/src/app.js`
- `packages/server/src/config/deployment.js`
- `packages/server/src/config/env.js`
- `packages/server/src/config/origins.js`
- `packages/server/src/config/razorpay.js`
- `packages/server/src/config/runtime.js`
- `packages/server/src/controllers/alpha.controller.js`
- `packages/server/src/controllers/analytics.controller.js`
- `packages/server/src/controllers/audit.controller.js`
- `packages/server/src/controllers/auth.controller.js`
- `packages/server/src/controllers/linked-accounts.controller.js`
- `packages/server/src/controllers/project.controller.js`
- `packages/server/src/controllers/team.controller.js`
- `packages/server/src/controllers/user.controller.js`
- `packages/server/src/controllers/visitor.controller.js`
- `packages/server/src/controllers/webhook.controller.js`
- `packages/server/src/middlewares/auth.js`
- `packages/server/src/middlewares/entitlements.js`
- `packages/server/src/middlewares/errorHandler.js`
- `packages/server/src/middlewares/rateLimiter.js`
- `packages/server/src/routes/v1/index.js`
- `packages/server/src/routes/v1/payment.routes.js`
- `packages/server/src/services/entitlementPolicy.js`
- `packages/server/src/services/origin.service.js`
- `packages/server/src/services/plan.service.js`
- `packages/server/src/services/retention.service.js`
- `packages/server/src/services/session.service.js`
- `packages/server/src/services/share.service.js`
- `packages/server/src/services/usage.service.js`
- `packages/server/src/services/verificationCode.js`
- `packages/server/src/utils/publicUser.js`
- `packages/server/tests/billing-policy.test.js`
- `packages/server/tests/community-entitlements.test.js`
- `packages/server/tests/deployment-config.test.js`
- `packages/server/tests/lazy-loading.test.js`
- `packages/server/tests/lite-plan.test.js`
- `packages/server/tests/max-plan.test.js`
- `packages/server/tests/nano-plan.test.js`
- `packages/server/tests/phase3-database.test.js`
- `packages/server/tests/quota-fixtures.js`
- `packages/server/tests/runtime.test.js`
- `packages/server/tests/security.test.js`
- `packages/server/tests/server-hardening.test.js`
- `packages/server/tests/tracking-reliability.test.js`
- `scripts/check-env.js`
- `scripts/test-phase35-postgres.mjs`
- `shared/constants/src/plans.js`
- `shared/types/src/database.d.ts`
- `supabase/community_core_schema.sql`
- `supabase/development_full_schema.sql`
- `supabase/migrations/20261218000004_phase35_integrity.sql`

The following pre-existing local paths were retained without Phase 3.5 edits.

- `packages/server/src/config/plans.js`
- `packages/server/src/routes/v1/alpha.routes.js`
- `packages/server/tests/vercel.test.js`
- `shared/constants/src/index.d.ts`
- `supabase/migrations/20261218000003_dual_deployment_and_promotions.sql`
