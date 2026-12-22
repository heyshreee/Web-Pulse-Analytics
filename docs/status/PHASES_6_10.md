# Status verification and rollout

## Phase 6 · Isolated recovery

Use a disposable Linux environment with Node, PostgreSQL binaries including pg_dump and pg_restore, redis-server, iproute2, libnftables, Python 3 and unprivileged network namespaces. Use the [database fixture setup](PHASE_1.md) and [worker setup](PHASE_2.md). Keep test credentials separate from all real services. Run one suite at a time.

```sh
node scripts/test-backup-restore-postgres.mjs
node scripts/test-redis-recovery.mjs
bash scripts/test-status-egress.sh
node scripts/benchmark-status-local.mjs
```

PostgreSQL 18.3 restored both editions to separate databases. The Cloud fixture compared the encrypted subscriber records and delivery IDs, verified a pending link after restore and moved the expired attempt to review. Only the remaining pending job could be claimed. This exercises data recovery within a disposable cluster. A new cluster also needs the restricted roles and external keys restored separately.

Redis 8.0.5 stopped and restarted with two processes. Both protected limiters failed closed and cross-process Socket.IO delivery recovered. This tests outage and reconnect behavior, not a hosted replica election. The nftables test applies the checked-in policy only inside a fresh loopback-only namespace. All twelve IPv4 and IPv6 TCP cases passed after proving the listeners were reachable before enforcement. The database and DNS exceptions are documentation addresses. Substitute exact approved endpoints in an isolated worker network and test again before any external use.

The PostgreSQL 17 worker benchmark drained three synchronized 64-check waves in 17.37, 17.19 and 17.23 seconds at 300, 60 and 30 second cadences. Four connections peaked with no waiting clients. These timings include simulated 100 ms targets. Production concurrency and geographic latency require separate measurement.

### Distributed acceptance

Use the three acceptance images from the [CI build steps](../../.github/workflows/ci.yml) and a dedicated local Docker socket. Run `bash scripts/acceptance/run.sh community`, then repeat for `cloud` and `upgraded-cloud`. The script uses internal networks, ephemeral credentials and disposable volumes. All three passed registration, isolated writes, membership, cross-node activity, server restart, Redis restart, full stack restart and persistence. Cloud also exercised the local billing fixtures with the hold in effect.

Here a private Docker 29 daemon ran in a separate WSL mount and network namespace. It used a copy of cached image data, matching cached dependencies and current API, shared, tracker and frontend sources rebuilt offline from the Phase 5 baseline. The ordinary acceptance stack does not include the standalone Status workers or browser site. Those have separate checks below. Memory contention interrupted an initial concurrent run. Limiting the daemon and container group and running database, browser and distributed tests separately resolved it. The local results supersede the Docker and firewall limitations in the earlier phase reports. They do not certify a clean remote build.

## Phase 7 · Local preview

Follow [Phase 3 browser prerequisites](PHASE_3.md), install the matching Playwright WebKit browser outside the checkout and use only disposable databases and loopback servers.

```sh
node scripts/test-status-browser.mjs public
node scripts/test-status-browser.mjs public webkit
node scripts/test-platform-local.mjs
node scripts/test-delivery-local.mjs
```

Chrome and WebKit passed at 1440 and 390 pixels including the public page, themes, keyboard navigation, accessibility assertions and cached withdrawal. A mobile visitor subscribed, confirmed from a local inbox, received an approved update and opted out. WebKit initially skipped links during tab navigation. Explicit zero tab indices now preserve document order. The fixture waits for the document to render before inspecting its title.

The optional Resend adapter uses `WP_MAIL_PROVIDER=resend`, `WP_MAIL_FROM` (plain sender address), `WP_MAIL_ORIGIN` and `WP_MAIL_TOKEN` on the isolated dispatcher. Tests use a loopback origin and disposable token. The only external origin accepted by this mode is `https://api.resend.com`. The adapter posts to `/emails` with the durable ID as the idempotency key. It expects a receipt ID, backs off on throttling and sends ambiguous responses to review. The [original adapter](PHASE_5.md) remains the default. Never reuse an application provider token for preview.

The domain fixture verified challenge replacement, conflicting claims, TLS routing approval, expiry and detachment with fixture DNS. Temporary local certificates exercised chain and hostname validation. The [independent platform drill](PHASE_4.md) stopped PostgreSQL, the customer worker and API together. Fresh desktop and mobile visits, operator updates, stale-feed alerts and recovery passed. All 54 public tables were unchanged. No real provider, DNS record or public certificate was used.

## Phase 8 · Release readiness

### Offline key rotation

Use a disposable clone for rehearsal. Stop API writes and all dispatchers, reconcile sending leases, verify a restorable backup and retain the old key separately. Use a temporary owner connection with access to both protected tables. Never elevate the dispatcher or API role. Give this one process `WP_ROTATION_DATABASE_URL`, the current `WP_STATUS_CONTACT_KEY`, an independent `WP_NEXT_CONTACT_KEY` (64 lowercase hex characters) and `WP_ROTATION_FREEZE=confirmed`. Inject secrets from protected configuration and keep them out of shell history.

Run `node packages/status-worker/src/delivery/rotate.js`. It locks both tables, rejects in-flight jobs and rotates email and webhook envelopes and keyed fingerprints in one transaction. Compare the count, verify consent links and deduplication, then change the API and dispatcher keys together before resuming. On a lost database acknowledgement, determine which key decrypts a controlled record before retrying. Reverse a confirmed rotation by swapping keys while still frozen. The delivery fixture verified rollback on a damaged final envelope, old confirmation and unsubscribe tokens, address deduplication, webhook decryption and reverse rotation.

### Candidate checklist

Keep the observer, control path, publication storage and alert relay independent of the application database and customer workers. Use a separate cookie-free origin for Status and dedicated networks for probes. Keep the existing four projects, deployment holds, protected branches and billing hold. The local rehearsal does not choose a host or region. Obtain capacity, outbound policy, retention, certificate, recovery objective and provider decisions before any external rollout.

Run `node scripts/test-phase35-postgres.mjs` with PostgreSQL 17. All 48 tests passed in isolation for fresh Cloud, upgraded Cloud and Community. An earlier concurrent run exhausted host memory. Run `node --test scripts/acceptance/status-release.test.mjs` to test the checklist and `node scripts/status-release-check.mjs <record.json>` for a read-only check in a clean checkout. Keep the record outside the repository.

The JSON object contains `revision` (full Git HEAD), `environment` (production), `billingHold` (true) and two maps. Each entry needs the same revision, a unique reviewable reference, an ISO timestamp in `at` and a result. The local checker flags evidence older than 24 hours for review.

- `evidence` requires a passed result for ci, security, codeql, distributed, restore, migrations, preview, egress, rollback, capacity and operator-alert.
- `approvals` requires an approved result for hosting, dns, push, merge, migration, deployment and rollback.

This checks completeness only. An operator must verify provenance, inspect CI and CodeQL on the precise revision, compare the intended migration list with the rehearsal and check deployment IDs, aliases and prior ready builds directly. Any future release must use the reviewed development-to-main path. No live evidence was supplied or generated.

## Phase 9 · Local rollout and rollback

`node scripts/test-delivery-local.mjs` starts a disposable Cloud API, isolated PostgreSQL and PostgREST, a public gateway, a restricted worker and local delivery sinks. It verifies the site and worker begin disabled. It starts the worker, checks readiness, enables the eligible organization and proves a second organization remains excluded. Diagnostics reject anonymous access and check the database under a read-only identity. On withdrawal the page returns 404, the worker stops, and the existing publication survives. Restoring the flag serves the page again. A separate freeze preserves pending IDs through dispatcher restart. These checks passed locally.

If activation fails, freeze new claims and delivery, withdraw access and keep independent reporting available. Preserve journals, outstanding IDs and additive tables, reconcile uncertain deliveries and restore only previously verified service builds under separate authorization. Confirm eligibility, session preservation, tracking, public withdrawal and alert recovery before resuming. Do not use page-level opt-out as an operational pause.

## Phase 10 · Operator diagnostics

Extended checks are separate from customer HTTP uptime and the independent platform feed. Use Node 24. Enable only the required process with `WP_STATUS_DIAGNOSTICS=true`. Give samplers no database or delivery credentials. Keep browser binaries and configuration under the operator's control. The browser option uses the same external Playwright installation as the browser fixture (tested with playwright-core 1.66.0 and matching WebKit). A missing browser produces a coverage gap.

Use one protected configuration file per service check. The following example uses a reserved test domain. Each real authorized host requires its own fresh random UUID challenge and a matching `webpulse-status=<challenge>` TXT record at `_webpulse-status.<hostname>`. Keep configuration identical across locations.

```json
{
  "id": "orders-certificate",
  "regions": ["east", "west", "south"],
  "routes": ["chat", "oncall"],
  "check": {
    "kind": "certificate",
    "url": "https://orders.example.test/",
    "challenge": "46db49e0-6a8a-4872-b082-59fc6548a4cd",
    "minimumDays": 14
  }
}
```

| Kind | Assertion |
| --- | --- |
| certificate | Trusted HTTPS chain, matching host and at least `minimumDays` complete days remaining (0–365). |
| dns | At least one A or AAAA answer matches the configured public IP `address`. All answers must be safe. |
| tcp | A pinned connection reaches the verified host on port 443. Arbitrary ports are excluded. |
| browser | The verified HTTPS response is a 200 HTML document of at most 64 KiB. Its visible text includes the literal `contains` string. |

The transport limits requests to ten seconds, rejects redirects and validates the peer before releasing bytes. Ownership loss, unsafe addresses and unavailable DNS produce gaps. The synthetic browser renders a single copy offline with scripts, service workers and secondary requests blocked. It does not exercise JavaScript apps, authentication or multistep transactions. The report contains the outcome and optional days remaining. No HTML or target URL is included.

### Regional collection and alerting

Run the CLI once per minute from an operator scheduler. Use 3–15 distinct location names. Give each sampler its `WP_DIAGNOSTIC_REGION` and an independent 32-byte signing secret in `WP_DIAGNOSTIC_KEY` as 64 lowercase hex characters. Give only the collector `WP_DIAGNOSTIC_KEYS_FILE`, a protected JSON mapping from region names to keys. Use a persistent local SQLite path in `WP_DIAGNOSTIC_DB` for the collector and delivery process. Keep this file separate from platform publication.

```sh
node packages/status-worker/src/diagnostics/cli.js sample check.json > east.json
node packages/status-worker/src/diagnostics/cli.js collect check.json east.json west.json south.json
node packages/status-worker/src/diagnostics/cli.js deliver
```

Transfer each location's report intact through operator-controlled storage. The collector checks its signature, region, configuration fingerprint and current or previous UTC minute. It accepts one vote per region per slot. Submit slots in order. A strict majority of configured regions determines up or down. Insufficient votes return a gap and retain the previous confirmed state. The first confirmed failure and each recovery enqueue one alert per route atomically. Changing the check or region list starts a fresh history. Close open on-call events before replacing a configuration.

For each enabled route supply `WP_DIAGNOSTIC_CHAT_ORIGIN` and `WP_DIAGNOSTIC_CHAT_TOKEN` or the corresponding `WP_DIAGNOSTIC_ONCALL_ORIGIN` and `WP_DIAGNOSTIC_ONCALL_TOKEN` only to the delivery process. These are protected operator relays using HTTPS except for loopback fixtures. Both expect a bearer token and idempotency key. The chat relay receives JSON at `/chat` with text. The on-call relay receives `/oncall` with trigger or resolve and a service deduplication key. Both include event ID, service, slot and state. No vendor account is configured. Run one delivery process per journal. Only explicit 429 non-acceptance retries, with 30, 60 and 120 second delays. Reconcile review records by event ID before any manual action.

### Verification

```sh
npm -w @webpulse/status-worker test
npm -w @webpulse/status-web test
node scripts/test-diagnostic-browser.mjs
```

Local DNS answers and pinned loopback sockets exercised safe and unsafe addresses, expiry warnings, TCP, trust, deadline and redirect behavior. WebKit asserted visible text without executing scripts or fetching an embedded image. Three simulated locations exercised duplicate, stale and unknown reports, missing coverage, failure, recovery, restart, throttling and lost acknowledgement. No external target, geographic host, CI service or production data participated.
