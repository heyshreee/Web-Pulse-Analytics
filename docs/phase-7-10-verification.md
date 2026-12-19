# Dual deployment verification and release assessment

Local verification on `feat/dual-deployment-phase1-config` covers the current working tree. It does not attest a published revision. No hosted database, provider transaction or deployment was used.

## Phase 7 — Marketing

Marketing, help, API documentation and installation examples use configured destinations. The Help Center reads the same five-plan catalog as pricing. Nano is free. Paid self-service plans are Lite, Pro and Max. Enterprise pricing is custom. Annual checkout is unavailable. Missing metadata, Community mode and held billing suppress paid actions. Eligible Cloud installations can show coupon guidance without publishing account-specific offers.

Chromium, Firefox and WebKit passed the local fixture matrix at 390, 768, 769, 1280 and 1440 pixels. Every width covered pricing, keyboard focus and navigation links. The 390 and 1280 runs also covered held, unavailable and promotion-enabled metadata, Cloud and custom public pages, installation examples and portal redirects. Browser traffic was intercepted. This does not verify public DNS, certificate chains or real sessions. A concurrent Firefox and syntax run exhausted host memory. Both passed when rerun sequentially.

### Repeating the marketing checks

Use isolated build directories with no local frontend secrets. Build marketing once with strict production origins and again with `WP_ALLOW_CUSTOM_ORIGINS=true` outside Vercel. The browser fixture expects HTTPS origins on the `api`, `cdn`, `marketing`, `v1-app` and `v2-app` subdomains of `example.test`. Set the matching five VITE URL variables. Use a local Chrome installation and Playwright Core with Firefox and WebKit browsers available through its browser path. The run used Playwright Core 1.66.0 outside the workspace via NODE_PATH.

```sh
node scripts/check-marketing-editions.cjs /path/to/cloud-dist /path/to/custom-dist chromium firefox webkit
```

Run engines individually on memory-constrained machines. The checker intercepts the managed host so its hostname-dependent defaults are exercised without contacting that host. It waits for each page to finish updating its canonical link before validating the destination.

## Phase 8 — Infrastructure and repository gates

| Check | Local result |
| --- | --- |
| Repository and templates | Eight workspaces, 49 documented environment names and 91 backend source files checked |
| Database | 26 migration files validated statically, 42 disposable PostgreSQL 17.12 tests passed |
| Server | 128 tests passed with each CLOUD_MODE value, 142 route entries verified by offline initialization |
| Tracker | 21 tests passed, dependency-free build checked |
| Shared | Constants 6, utilities 16 and types 4 tests passed |
| Frontends | Marketing 11, V1 13 and V2 15 tests passed |
| Builds | Strict Cloud and custom builds passed for all three frontends. All six outputs passed the repository chunk budgets |
| Quality | Available workspace lint, type checks, tests, builds and CSS verification passed. Marketing had 2 lint warnings, V1 had 12 and V2 had 4. Vite warned about large dashboard chunks |
| Compose | Default, proxy, Redis and combined full configurations validated with Compose 2.40.3. Both editions passed the eleven-container [distributed acceptance run](local-container-acceptance.md) on Node 24 |
| Workflow | YAML parsed locally. The proxy and Redis smoke checks passed locally. Track hosted checks on the review PR |

The two server runs repeat the suite under different defaults. Some tests explicitly set their own deployment mode. Main workspace checks used Node 24.19.0. Node 22.24.0 was used for the local service exercise and Community Redis regression. The complete Node 22 compatibility matrix remains unverified.

## Phase 8.5 — Integration review

- A custom standalone tracker URL could select the managed collector. It now derives the origin and preserves explicit API overrides. A hostname sharing the managed CDN prefix is treated as independent. Queue and legacy tests passed.
- Marketing originally rejected custom production origins even with explicit opt-in. The shared guard now permits the isolated marketing build, preserving strict default validation. Tests reject browser secrets and unapproved origins.
- The old Compose dev profile mounted the entire checkout in frontend containers. Frontend images now copy selected sources and exclude environment files. The optional Community Redis store is isolated from managed Cloud, Functions and REST stores. Parallel initialization installs a single client error handler.
- A local PostgreSQL database alone does not provide PostgREST. Email verification also requires delivery. The [installation guide](deployment/community.md) records these dependencies. SMTP, automatic verification without email and a bundled database gateway are not supplied.
- A separate read-only Codex reviewer inspected the implementation and followed up on fixes. The [findings and residual risks](local-container-acceptance.md#independent-review) remain part of the release decision.

## Phase 9 — Acceptance evidence

The database harness exercised fresh Community and Cloud schemas and an upgrade snapshot. It covered role boundaries, account and session behavior, team and integration writes, tracking aliases, concurrent creation, ingestion, rollback, retention, quote binding, promotion reservations, capture recovery, refunds, administration and shared discovery. Community HTTP authentication and membership reads used a local database adapter. This is separate from the browser fixtures.

Earlier [V1](phase-5-v1.md), [V2](phase-6-v2.md) and [shared-project](phase-6-5-shared-projects.md) reports document dashboard checks. [Checkout](phase-4-checkout.md) and [reconciliation](phase-4-5-reconciliation.md) describe the fixture-backed payment flows. Both editions passed registration through tracker ingestion and dashboard API reads over real local PostgREST, including eviction of an existing socket on membership removal. The [test report](local-container-acceptance.md) distinguishes this from a continuous browser journey. External mail, OAuth, provider settlement and the full browser and plan matrix remain unverified.

## Phase 9.5 — Local security and performance evidence

Role tests deny direct anonymous and authenticated database access to protected functions. The server checks session purpose and revocation, project access, payment replay and held billing. Browser secret and origin checks passed. No external security audit, hosted dependency scan, container scanner or production load test was performed.

A local persistent Node listener behind Nginx 1.28.3 used the supplied proxy configuration with the upstream and listener changed to loopback ports. After readiness, 32 sequential warm HTTP health requests measured p50 **6.84 ms** and p95 **11.78 ms** by nearest rank. The measurement includes response parsing, uses no DNS or TLS and performs no database query. It cannot explain production latency. A proxy WebSocket handshake and Redis-backed room delivery between two local servers passed separately. On Redis 8.0.5, 3 of 20 concurrent calls succeeded against a limit of 3. The ingestion bucket remained independent.

## Phase 10 — Release decision

**Hold the release.** The [release runbook](deployment/dual-release.md) lists the deployment order, database prerequisites, owners’ approval points and rollback checks. The [transaction and socket follow-up](local-container-acceptance.md#follow-up-implementation-and-rerun) passed both local editions. Verify restore procedures before staging and review hosted grants under separate approval. Require exact-revision CI including the container job, security checks and approvals before any hosted changes. Production payment creation remains disabled by design. Phase 11 has not started.
