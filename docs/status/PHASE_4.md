# WebPulse platform status and outage runbook

Phase 4 is implemented and tested locally. The [architecture](ARCHITECTURE.md) and [OpenSpec change](../../openspec/changes/archive/2026-12-22-add-webpulse-status/design.md) retain the infrastructure approval gates.

## Public hosting

For independent reporting, expose only the signed public snapshot as `/snapshot.json` with `Content-Type: application/json` and caching disabled on a separate HTTPS origin. Keep the journal, keys and control routes private. Configure `WP_SNAPSHOT_ORIGIN` (origin only, no trailing slash) and `WP_VERIFY_KEY_PEM` (multiline Ed25519 public key) together in the Status project. Verify the revision, timestamps and an operator update in preview before promotion. Each warm instance refreshes on request at most every ten seconds. On feed loss it retains the last verified state and marks observations stale after three minutes. A cold instance reports unknown. Never revert to on-demand checks during a known incident.

The `webpulse-status` Vercel project serves `https://status.webpulseanalytics.tech` from `packages/status-web`. Keep it disconnected from automatic Git deployments. Its CNAME is managed in Namify. Verify the recommended target in Vercel before any DNS change.

The Functions entry point checks four fixed public endpoints on demand and reuses observations for at most one minute per instance. It omits historical metrics and incident claims. Check the root, assets and `/api/v1/platform/status` over HTTPS after promotion. Customer routes default off and require separate API and database activation. Keep the persistent observer, signed journal, operator controls and alerts on independent infrastructure. The local drill below tests that full path separately.

## Reproduce the local drill

Use Node 24 and the [Phase 3 local prerequisites](PHASE_3.md), including PostgreSQL 17, PostgREST, Chrome, Playwright Core and axe-core. From the repository root with dependencies installed, run

```sh
npm --workspace=@webpulse/tracker run build
node --test packages/server/tests/health.test.js packages/server/tests/platform-health.test.js
node --test packages/status-worker/tests/platform.test.js
node scripts/test-platform-local.mjs
node scripts/test-status-browser.mjs public
openspec validate add-webpulse-status --strict
```

The platform drill clears inherited application credentials and provisions a disposable Cloud installation on loopback. It supplies random test credentials and an ephemeral signing key. It launches separate observer, control, watcher and customer-worker processes. It serves repository HTML shells locally, runs the real Express app and status gateway and captures alerts on loopback. It stops and restarts only its own PostgreSQL cluster. Each observer process is stopped after one cycle to advance the drill without waiting a minute. The freshness test advances the reader clock 181 seconds. Browser screenshots go to the OS temporary directory as `wp-status-platform-1440.png` and `wp-status-platform-390.png`.

## Independent hosting requirements

Host the observer, journal, public shell, private operator access and alert delivery outside the WebPulse application hosting, login, customer worker, queue and database. Run the heartbeat watcher in a separate failure domain from the observer and writer. Keep an independent path to the alert provider. Use synchronized UTC clocks. Provision the operator channel through a private authenticated tunnel with independent identity and MFA. Restrict ingress, cap request rates, redact authorization headers and disable request-body logging. Never expose the control listener through the public status proxy.

Use a single writer with durable local storage and a private directory for SQLite, distinct from the public snapshot directory. Back up the journal with a SQLite-aware backup, protect backups and exercise restoration before launch. Monitor disk usage and plan journal retention. Keep the signing key private. Mount only the signed snapshot directory read-only at the web process and provision the trusted verification key separately. The writer needs atomic same-directory rename. Preserve the highest committed revision during recovery. Readers reject older revisions in memory. A new reader relies on the durable origin retaining the latest signed file.

Run each entry point with an isolated environment. Origins have no trailing slash, credentials or path. The observer and alert clients require HTTPS except for HTTP on `127.0.0.1`. Generate different random bearer tokens for each role, using 32 random bytes encoded as hex. Use protected secret injection. Keep credentials and state files outside the checkout.

| Process | Entry point and configuration |
| --- | --- |
| Diagnostic target | Existing Cloud API, explicitly enabled with `WP_PLATFORM_DIAGNOSTICS=true`, `WP_PLATFORM_DIAGNOSTIC_TOKEN` and `WP_PLATFORM_READ_KEY`. The latter is a dedicated PostgREST credential restricted to reading the ID columns of projects and user sessions under RLS. The fixture grants these privileges only to a local role. No service-key fallback. |
| Control | `npm -w @webpulse/status-worker run platform:control`. Bind loopback `WP_CONTROL_PORT` (default 5181). Supply `WP_JOURNAL_FILE`, `WP_SNAPSHOT_FILE`, `WP_SIGNING_KEY_FILE` (Ed25519 PKCS8 PEM), `WP_OPERATORS` (JSON object mapping individual operator names to separate bearer tokens), `WP_OBSERVER_TOKEN` and alert settings. |
| Observer | `npm -w @webpulse/status-worker run platform:observe`. Supply distinct `WP_MARKETING_ORIGIN`, `WP_V1_ORIGIN`, `WP_V2_ORIGIN`, `WP_API_ORIGIN`, plus `WP_PLATFORM_DIAGNOSTIC_TOKEN`, `WP_PROBE_FILE` (dedicated receipt database), `WP_CONTROL_ORIGIN` and `WP_OBSERVER_TOKEN`. |
| Public origin | `npm -w @webpulse/status-web start`. Supply `WP_STATUS_SITE_ORIGIN`, `WP_SNAPSHOT_FILE` and `WP_VERIFY_KEY_FILE` (Ed25519 SPKI PEM). Defaults to loopback port 5180. Omit `WP_STATUS_API_ORIGIN` for a platform-only instance. The optional customer gateway remains separate under `/p/:slug`. |
| Watcher | `npm -w @webpulse/status-worker run platform:watch`. Supply `WP_STATUS_SITE_ORIGIN` and alert settings. Every 30 seconds it reads the public feed, checks the original observation time independently and reports transitions to stale or restored. |
| Alert settings | `WP_ALERT_ORIGIN` and `WP_ALERT_TOKEN` for authenticated JSON POST to `/alerts`. Accept a 2xx only after durable receipt. Control alerts include ID, revision, component, status and time. Deduplicate by writer and ID. Watcher transitions include component, status and time. Use an independent credential for the watcher. |

The public site supports GET and HEAD on `/` and `/api/v1/platform/status` and serves its own assets. It has no analytics tracker or login. The customer slug constraints reserve `platform` and `webpulse`. The platform endpoints never query the customer API. A missing or unverifiable first snapshot produces unknown. A failed refresh preserves the most recent verified revision and timestamp. At three minutes the observations become stale and lose all healthy claims. Operator changes do not renew observations. The page revalidates on visibility changes and every minute.

**Cookie release gate.** A host-only API session cookie stayed off the sibling status host in the local browser test. A synthetic parent-domain cookie was eligible on both siblings. Before approving the proposed hostname, confirm host-only session scope, including any older cookies created with `COOKIE_DOMAIN`. If broad cookies remain, choose a separate registrable domain or complete an approved cookie migration first. Strip cookies and authorization at public ingress and suppress cookie logging. Review independent DNS control, certificates, caching, throttling, origin reachability and provider failover before activation. No live cookie, DNS or provider inspection was performed here.

## How to interpret a failure

The observer performs one parallel round, then waits 60 seconds. Requests have a four-second deadline, a 512 KiB response limit and no redirect following. Website, Dashboard and Beta dashboard require HTTP 200, the expected title and the root element. Keep the markers synchronized with intentional shell changes. API liveness failure by transport or server error is a major outage. A running API with explicit failed readiness is degraded. Inaccessible diagnostics leave unconfirmed dependencies unknown.

`GET /health/live` checks the running process. `GET /health/ready` returns 200 or 503 with restricted, coarse check outcomes. Both require the diagnostic bearer and reject browser cookies and origins. Database and authentication checks issue concurrent HEAD requests with a shared 1.5-second deadline. A permissions error or ambiguous 4xx supplies no positive evidence. The authentication check covers session storage only. Ingestion reuses the tracker ID validation and event classifier, then persists a synthetic receipt in the observer's SQLite sink. This does not prove durable customer ingestion. Billing checks configuration and handler presence, treating an intentional billing hold as expected. No probe creates a session, sends a payment webhook or exercises a transaction.

A confirmed adverse observation opens an automatic incident immediately. Unknown evidence cannot resolve it. The next confirmed healthy observation closes it. The most severe current disruption takes precedence over maintenance. An audited override temporarily sets the headline while observations and automatic incidents continue. UTC history counts observed component checks. Unknown outcomes are missing, maintenance is excluded from adjusted results, and gaps are never counted as successes. The site shows 30, 60 or 90 days. The public projection retains up to 50 recent resolved incidents within 90 days, subject to its size bound, and up to 40 latest updates per incident. The private journal retains the original commands.

## Operator procedure during an outage

1. Open the independent site from a fresh browser. Compare the last observation time with UTC and inspect affected services. A stale feed is a monitoring incident. Check the watcher, observer, writer, disk and signed publication path independently.
2. Connect through the private operator tunnel. Use `Authorization: Bearer <operator-token>` without cookies or browser origin. Read `GET /operator` for the current revision and incident IDs. The observer has access only to `POST /observations`. Revoke an operator by removing their credential and restarting the private control process.
3. Send `POST /operator` with `Content-Type: application/json`, a content length up to 4096 bytes, the latest numeric `revision`, a private `reason` and one action below. Never put secrets or private diagnosis in public titles or messages. All times in commands are Unix milliseconds. A successful response includes the new revision and relevant ID. Refresh before every edit. On rejection or an uncertain response, read the current state and reconcile before resubmitting.

| Action | Additional fields and effect |
| --- | --- |
| `open` | `title`, `components` and `severity`. Open a manual incident if the existing automatic incident does not cover the impact. |
| `update` | `id`, `message`. Append a public update to an active incident. |
| `override` | `status` and `until` within 24 hours. Use `degraded`, `partial_outage` or `major_outage` for status or incident severity. A healthy override is forbidden. |
| `clear` | Withdraw the manual classification immediately. |
| `schedule` | `title`, `components`, `start` and `end`. Schedule up to 90 days ahead for up to seven days. |
| `cancel` | Maintenance `id`. Remove a future window or end an active one. |
| `resolve` | Manual incident `id` and final public `message`. Automatic incidents close on confirmed recovery. |

Component identifiers are `marketing`, `v1`, `v2`, `api`, `authentication`, `ingestion`, `database` and `billing`. For example, after reading revision 17, a responder could send

```json
{"revision":17,"action":"open","components":["api"],"severity":"major_outage","title":"Reports are unavailable","reason":"Confirmed by the on-call operator"}
```

4. Confirm the changed public revision in a new browser and verify alert receipt. A publication failure can follow a successful private commit. The control process retries publication every five seconds and republishes on restart. Alert delivery has its own persistent retry queue. The watcher retries failed transitions on its next poll. Escalate through the independent on-call path if delivery is impaired.
5. Continue posting updates during recovery. Confirm new observations and recovery alerts, resolve manual incidents, clear overrides, and verify the public history and adjusted uptime. Preserve the private journal for review. For a reporting rollback, stop the affected independent process, retain trusted state and keys, and allow the site to mark old evidence stale. Never reset the journal to clear an incident.

## Local verification record

| Exercise | Observed result |
| --- | --- |
| Diagnostics and safety | Both legacy health contracts passed. Restricted liveness stayed responsive through failed and hung reads. Readiness failed closed. Invalid credentials, an incorrect HTML shell and missing sink produced the expected adverse or unknown outcomes. All 51 public tables matched before and after probing. |
| Operator boundary | Customer credentials, cookies, cross-role writes, reserved slugs, duplicate observations and obsolete revisions were rejected. Audited overrides expired and could be cleared. Maintenance, adjustment, signature tampering, revision rollback, publication retry and alert redelivery passed. |
| Simultaneous outage | Stopped the real local customer worker, PostgreSQL cluster and API listener. A new observer cycle raised a major outage. A responder published an update, issued and withdrew an override and resolved a manual incident. The alert sink received the outage and website recovery while all three services remained down. |
| Fresh visitors | Chrome at 1440×900 and 390×900 displayed all eight services and the public update with no horizontal overflow, script errors, third-party requests or axe violations. The customer website regression passed on desktop and mobile. |
| Reporting loss and recovery | Advancing the reader clock retained the observation timestamp, removed healthy claims and triggered a separate watcher alert. Restoring the fixture database and API produced a recovery alert and operational page with resolved incident history while the customer worker remained stopped. |

The first drill exposed an unhandled idle setup connection when PostgreSQL stopped. The harness now closes that pool first. A reset PostgREST connection also returned an ambiguous 400. The drill asserts unavailable readiness and accepts unknown evidence for that response, while the deterministic 503 test requires a failed dependency.

Implementation spans the server diagnostics and shared event classification, the worker's `src/platform` modules and scripts, the independent status reader, gateway and renderer, associated tests, the local database harness and this drill. Workspace verification, example environment checks, syntax, migrations, tracker build, lint, type checks, builds and tests passed locally. The server passed 139 tests in each mode, status worker 12 and status web 4. The public image built locally with a cached Node 24 base. No hosted provider, real notification delivery, production dependency, external DNS, payment processor or live customer traffic was tested. Subscriber delivery and later phases remain pending.
