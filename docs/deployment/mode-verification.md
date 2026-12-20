# WebPulse edition setup and verification

19 December 2026 · Local working tree based on `b2636a9` · Production inspected read-only

**Community and Cloud passed the local customer journey. Managed Cloud has an unresolved ingestion failure.** The four active deployments serve `628021f`. The [pending SQL repair](../../supabase/migrations/20261219101752_reconcile_legacy_accounting.sql) and application changes are local. Billing and promotions remain off.

## Choose an edition

| Setting | Self-hosted Community | Cloud test installation |
| --- | --- | --- |
| Fresh empty local database | [Community bootstrap](../../supabase/community_core_schema.sql) | [Cloud bootstrap](../../supabase/development_full_schema.sql) |
| `CLOUD_MODE` | `false` | `true` |
| `WP_MANAGED` for local tests | `false` | `false` |
| `BILLING_ENABLED` and `BILLING_HOLD` | `false` and `true` | `false` and `true` |
| Access for a new account | No commercial quotas, V1 and V2 | Nano, one project, 10,000 monthly events, V1 |
| Operational rate limits | Enabled | Enabled |

**Using hosted Cloud as a customer.** [Register in V1](https://app.webpulseanalytics.tech/register), verify the email, then open Projects → New Project. Use a short name and the exact website origin. Under Integration, complete the requested website verification, copy the CDN snippet into the site head and load a page. Check for Events received and confirm the pageview under Overview. Existing Cloud users should wait for the accounting repair before relying on new data. [V2 Beta](https://beta.webpulseanalytics.tech/login) requires an eligible plan. There is no public checkout during the billing hold.

**Running either edition locally.**

1. Follow [Community prerequisites](community.md) for Docker Compose and a local Supabase-compatible stack. Use a separate new database for each edition, with the corresponding bootstrap above. A mode flag alone cannot convert an existing database. Never apply a bootstrap to a populated database.
2. Copy the root `.env.example` to a private `.env` for Compose. Set the flags above, `NODE_ENV=development`, `WP_RUNTIME=persistent`, a fresh `JWT_SECRET`, the server-reachable local `SUPABASE_URL` and matching server-only `SUPABASE_SERVICE_KEY`. Configure `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` for real verification emails. Clear unused provider placeholders. Leave Redis settings empty for a single local process. For Community only, the optional Redis profile can provide shared rate limits.
3. Keep the default browser origins consistent. V1 uses `http://localhost:5173`, the marketing site and tracker use `http://localhost:5174`, and Beta uses `http://localhost:5175`. Set `BACKEND_URL` and `VITE_SOCKET_URL` to `http://localhost:3000`, `VITE_API_URL` to `http://localhost:3000/api`, and `VITE_CDN_URL` to the marketing origin. Keep the cookie domain empty locally. Configure the same frontend origins on the API. Avoid mixing localhost and numeric loopback within one installation.
4. From the repo root, validate and start the stack. The API health check alone does not test an analytics write.

```sh
docker compose --profile full config --quiet
docker compose --profile full up -d --build --wait
node scripts/health-check.js --url=http://localhost:3000
curl -fsS http://localhost:3000/api/v1/meta
```

5. Confirm the edition and billing flags. Visit [local registration](http://localhost:5173/register), then follow the customer journey above using a local test website. Check the script request on 5174 and the collector request on 3000. Refresh the project and confirm the counts persist. Stop the services with `docker compose --profile full down`. Keep volumes intact.

For public Community hosts, build with `WP_ALLOW_CUSTOM_ORIGINS=true` and explicit HTTPS origins as described in [Community operations](community.md). Managed Cloud uses the [separate Functions and shared service configuration](dual-release.md). Keep server credentials out of Vite.

## What was verified locally

- Tested the working tree with Node 24, PostgreSQL 17.12, PostgREST 16.8, the persistent API, three Vite apps and Chrome. Separate loopback installations ran sequentially. A local mail adapter delivered codes to the test harness. The actual verification handler issued the session.
- Both editions passed registration, email verification, V1 project creation, copying the rendered Integration snippet, loading it on a separate local HTTP site, receiving HTTP 200 from the tracker and collector, and showing one visitor and one event after reload. A second project returned 201 in Community and 403 on Cloud Nano. V2 showed projects for Community and the access restriction for Nano. Owner deletion and logout returned 200, and the session was invalid afterwards.
- Fixed numeric loopback CSP, V1 versus V2 detection on shared hosts, usage reads, misleading capacity defaults and a post-deletion error. Cloud project creation and quota accounting first failed on the legacy database fixture with PostgreSQL error 42703. After repair, duplicate usage rows totaling 37 became one row totaling 37 with both originals archived. The existing session and counter survived. A forced duplicate counter aborted the repair and rolled back the usage merge.
- Passed 230 workspace tests, 129 additional Cloud server tests and 42 disposable PostgreSQL tests. Workspace verification, example environment, syntax, 27 migration files, CSS checks, lint, workspace type checks, tracker build, builds and bundle budgets passed. The shared types check used its structural fallback because workspace `tsc` was absent. Vite warned about large chunks.
- Compose 2.40.3 validated both full profiles and the Redis/proxy configuration. Custom HTTPS builds passed for all three frontends. Marketing tests passed in Chrome at 390, 768, 769, 1280 and 1440 pixels.
- The [full Docker acceptance suite](../local-container-acceptance.md) subsequently passed on fresh Community, fresh Cloud and upgraded Cloud. Each stack ran 11 containers, including two API nodes. All 26 application and simulated billing checks and three policy checks passed. The separate Community Redis limit check also passed.

## Local provider checks

The follow-up used disposable PostgreSQL and PostgREST installations for each edition. All server tests passed twice, 131 with each mode setting. Workspace checks, example configuration, syntax, migrations, tracker build, server lint, typecheck and build passed.

| Flow | Result |
| --- | --- |
| Email, both editions | Resend accepted registration, resend and password reset messages addressed to its test sink. The API retrieved the messages by ID. The replacement code worked, the previous code and replay failed, and the Beta reset link revoked the old session. Welcome, sign-in and password change notifications were captured locally. |
| Google, both editions | Chrome reached Google's account prompt on both ports with the localhost client. Separate tests used synthetic Google responses and locally signed ID tokens. Both dashboards created cookie sessions. Account creation, linking, repeat login, wrong audience, unverified email, conflicting identity and redirect rejection passed. |
| Website ownership, both editions | A loopback HTTP site and UDP DNS server served the API's challenges. Missing and incorrect proofs failed. Correct file and TXT proofs persisted. The DNS worker detected removal and recovery. Backdating the missing record by eight days triggered suspension and a fresh proof restored verification. |
| Self-host billing | Even with test credentials and billing requested, order creation and verification returned 503 with `BILLING_DISABLED`. |
| Cloud billing | The local API created a Razorpay test order. Chrome completed the hosted netbanking simulator through a local checkout page. Invalid signature rejection, Pro upgrade, one ledger entry after callback replay, amount and Resend receipt retrieval passed. An earlier test order was left unpaid when the browser harness checked the popup before navigation. |

**Google configuration.** Use one web client with both `http://localhost:5173` and `http://localhost:5175` listed as authorized JavaScript origins. The default client reached the V1 prompt and returned `origin_mismatch` on Beta. A separate existing localhost client worked on both. Set `GOOGLE_CLIENT_ID` on the API and the same `VITE_GOOGLE_CLIENT_ID` on both dashboards before starting them. For authorization-code exchange use the matching server-only secret. No client registration or saved environment file was changed.

On the tested Windows workstation, use this PowerShell override in each local development shell before launching the services with isolated database settings. It selects the existing localhost client for the dashboards' access-token flow.

```powershell
$clientFile = Join-Path $env:LOCALAPPDATA 'WebPulseLocal/localhost-google.env'
$client = (Get-Content -LiteralPath $clientFile -Raw | ConvertFrom-StringData).GOOGLE_CLIENT_ID.Trim('"', "'")
if ($client -notmatch '^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$') { throw 'Invalid localhost client' }
$env:GOOGLE_CLIENT_ID = $client
$env:VITE_GOOGLE_CLIENT_ID = $client
```

**Cloud sandbox only.** Use a disposable local Cloud installation, `NODE_ENV=test`, `WP_MANAGED=false`, `BILLING_ENABLED=true`, `BILLING_HOLD=false`, `PROMOTIONS_ENABLED=false`, an `rzp_test_` key ID and its matching server secret. Keep production billing on hold. The sandbox ran in a temporary process. No live money moved.

## Production evidence

| Project | Active Ready deployment | Previous Ready deployment |
| --- | --- | --- |
| API | `dpl_EViKtd44LVrHY2k4k8xJ91MYcGfM` | `dpl_x9CcNLrxztAuc2EFLA17wYpW9nxT` |
| V1 | `dpl_3CBTjCCningBhD5tKERmY6NXe1Jf` | `dpl_2RYKDNW61oedvuvZZFmaGxy1AX5F` |
| Beta | `dpl_HgLdsoaVg6KLZjJti77yaFWA4fBd` | `dpl_AFDPyqDQj3fm7LdJdhRRHMGtn1xU` |
| Site and CDN | `dpl_BYMqBAn8PsE6tsUVXaNi1iGAjP3p` | `dpl_BitFktSmAtT5Q8tt2BfExn9aJBvw` |

GitHub CI, security and CodeQL passed on [the serving revision](https://github.com/heyshreee/Web-Pulse-Analytics/commit/628021f9205f2c6fb28525c00f11cce6e23ee202) and [main](https://github.com/heyshreee/Web-Pulse-Analytics/commit/f10428f0ea3ad12a3074d93be51da051ac29f709). Only two OpenSpec documents differ. The GitHub orchestrator remains manually disabled. All four Vercel ignore commands remain active. The canceled main builds did not replace the serving deployments.

All six domains resolved with valid TLS. The apex redirected to www with 308. The site, V1, Beta and CDN returned 200. The CDN served JavaScript with nosniff. API health and script checks passed. Both dashboard origins received credentialed CORS, the Engine.IO WebSocket handshake succeeded and anonymous projects returned 401. Chrome at 390 and 1280 pixels loaded pricing, getting started, both login and registration pages, and redirected both protected project routes to login. No horizontal overflow or broken loaded images were observed. Third-party and production write requests were blocked.

Seven sequential fresh HTTPS requests to health via BOM1 and IAD1 returned 200. Total times in ms were 2143, 441, 432, 420, 508, 626 and 500. Nearest-rank p50 was 500 ms and p95 was 2143 ms. Median DNS, TCP and TLS durations were about 13, 67 and 81 ms. Median time from TLS completion to first byte was 303 ms, including network and proxy time. Runtime logs did not establish which requests were cold or isolate database and Redis latency.

**Production blocker.** At 10:06:50 UTC the API recorded an event accounting failure. PostgreSQL reported a missing `usages.user_id` during the same minute. The catalog also lacks `usages.count`, `usages.period`, `counters.key`, the required usage and counter unique indexes, `plans.allowed_origins_limit`, `projects.is_public_shared` and the Alpha usage table. Duplicate project-month buckets exist. The ledger includes the prior eight rollout migrations. The [release runbook](dual-release.md) describes the local forward repair, backup and reconciliation checks. Keep the repair pending until separately authorized.

**Outside this verification.** No production login, ingestion, provider payment, password change, cleanup invocation, migration, push or deployment. The database rehearsal used synthetic fixtures. Personal Google consent and token issuance, real recipient mailbox delivery, public DNS propagation and external webhook delivery were not exercised. No production self-host instance was specified. Temporary local servers were stopped.
