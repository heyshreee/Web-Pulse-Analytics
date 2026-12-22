# Status delivery and advanced capabilities

All new capabilities are opt-in. The [customer guide](CUSTOMER_PAGES.md) describes the consent flow. The platform observer and independent operator alerts continue on their separate path.

## Configuration and rollback

Run the Cloud API with the existing Status flag. Notifications additionally require `WP_STATUS_NOTIFICATIONS=true` and `WP_STATUS_CONTACT_KEY` on both the API and the dispatcher. Generate an independent 32-byte random key encoded as 64 lowercase hex characters. Keep it in protected server configuration. Never expose the key to the status site, dashboards, customer worker or public frontend builds. Provision key backups and a re-encryption procedure before any live rotation. New pages default to disabled. Only an active owner or admin can enable subscriptions in the Status controls.

Use Node 24 to run `npm -w @webpulse/status-worker run dispatch` as a separate service. Provide only the two notification settings above and the following dispatcher settings.

| Setting | Purpose |
| --- | --- |
| `WP_DISPATCH_DATABASE_URL` | Direct PostgreSQL connection for a dedicated NOINHERIT login granted only `wp_status_dispatch`. Use verified TLS outside loopback. Never supply a Supabase service key. |
| `WP_STATUS_SITE_ORIGIN` | Canonical public gateway origin without a path or trailing slash. Email links always use this configured origin. |
| `WP_MAIL_ORIGIN` and `WP_MAIL_TOKEN` | Operator-controlled mail adapter origin and separate protected bearer token. Use HTTPS except for the loopback fixture. No provider was selected or provisioned. |

The protected outbox is written in the same transaction as consent or public event publication. Deferred triggers wait for the complete component set. Unpublished pages, hidden associations and draft text cannot create public incident mail. A manager may add a private postmortem after resolution or explicitly publish it as a new timeline entry. An approved maintenance revision replaces older unsent content. Suppressed revisions are cancelled at dispatch. The dispatcher checks approval, publication, subscription generation, opt-out, preferences and content fingerprint before sending. Per-recipient ordering, row locking and a unique page, event, recipient and channel key prevent duplicate dispatch. A 30-second lease fences late completions.

The adapter receives JSON at `POST /messages` with `id`, `to`, `subject` and plain `text`. Honor the stable `Idempotency-Key` equal to the outbox ID. A 2xx means accepted, not inbox delivery. Only explicit non-acceptance (429 or 503 with `X-Delivery-Accepted: false`) retries after 30, 60 and 120 seconds. The fourth failed attempt stops. Invalid requests or rejection are terminal. An ambiguous response, timeout, lost connection or abandoned lease requires manual reconciliation against the original provider ID. Never replay a review record automatically. A delivery already handed to the provider cannot be recalled.

For rollback, freeze dispatch workers and new feature traffic, preserve the database and outstanding IDs, then disable the API notification flag. Verify the earlier public read path and manager actions. Preserve the contact key while records exist. Reconcile any uncertain in-flight jobs before resuming. Disabling subscriptions on an individual page intentionally cancels unsent records and is different from temporarily stopping the process. Keep migrations additive. Never apply a destructive reverse migration to clear the queue.

## Consent and privacy

The same-origin public gateway accepts only bounded JSON POSTs for subscribe, verify and unsubscribe. It forwards neither credentials nor caller-provided forwarding headers. The API limits consent requests to 20 per minute per client alongside the existing public throttle. An eligible address receives an expiring confirmation. Already confirmed, unknown and duplicate requests share a generic response. The 30-minute confirmation and independent opt-out secrets travel in URL fragments, are cleared by the browser and require explicit POST actions. Never log request bodies, email links or provider response text. Page-scoped deduplication uses a keyed address fingerprint. AES-256-GCM protects contact details and link material. Administrators see masked email hints and sanitized delivery state. Removal revokes consent. Retention, erasure schedules and production key management require review.

## Signed webhooks

Enable `WP_STATUS_WEBHOOKS=true` separately on the API and dispatcher. Under **Subscribers**, register an HTTPS destination without credentials, query or fragment and a new 32-byte signing secret as 64 lowercase hex characters. Configure the receiver separately with the same secret. Publish the displayed TXT record and verify it within 24 hours. Keep the record in place. Every delivery repeats DNS proof, validates all addresses, pins the connection, checks the remote peer and TLS identity, enforces deadlines and byte limits, and refuses redirects. Remove and register again to change the destination or rotate the signing key.

Verify the original request bytes before parsing. The lower-case hex HMAC-SHA256 in `X-Status-Signature` covers the ASCII seconds timestamp from `X-Status-Time`, a dot, `X-Status-Id`, another dot and the raw JSON bytes. Reject more than five minutes of clock skew, invalid signatures, mismatched IDs and duplicates. The [receiver example](../../packages/status-worker/src/delivery/webhook.js) takes an atomic reservation callback. Persist the event ID and work together before acknowledging. A 429 permits a retry with the same logical ID. Ambiguous acknowledgements require review. Isolate the dispatcher network and independently enforce egress limits before enabling any external endpoint.

## Custom hostnames

Use the authenticated Status API under `/api/v1/status` as an active owner or admin. Set `WP_STATUS_DOMAINS=true` separately from delivery. Request one hostname per page with `POST /pages/:id/domain` and a JSON `hostname`. GET the same path to read the challenge. Publish `webpulse-domain=<challenge>` at `_webpulse-domain.<hostname>` as TXT. Changing the hostname removes the former mapping immediately.

The routing operator must independently verify certificate issuance, HTTPS routing and host isolation before putting a hostname in the comma-separated `WP_STATUS_TLS_HOSTS` allowlist. Run a dedicated gateway with `WP_STATUS_CUSTOM_HOST=true`, its exact HTTPS `WP_STATUS_SITE_ORIGIN` and the fixed API origin. Terminate HTTPS at a trusted edge with strict SNI and Host matching. Only the mapped root, its history cursors and local assets are served there. Email subscription controls and consent links remain on the canonical status origin. No user-supplied forwarding header determines a binding.

POST to `/pages/:id/domain/verify` within 24 hours of the challenge. The service checks DNS and the routing allowlist. Verification lasts 24 hours. Renew before expiry by requesting the same name again, replacing the TXT value and verifying the new challenge. On loss of control, remove the TLS allowlist entry immediately and DELETE the binding. Unpublished, expired, unapproved and detached names stop serving the page. Another page requires a distinct challenge and verification. No automated certificate issuance or DNS changes are included.

## Regional quorum

Enable `WP_STATUS_REGIONAL=true` only for a dedicated pair of the existing customer workers. Set `WP_STATUS_REGION=primary` on one and `WP_STATUS_REGION=peer` on a worker in the other location. Keep single-region workers out of that pool. Only the primary schedules slots. A single capacity reservation spans two sequential, independently authorized attempts. The primary uses at most half the remaining lease. The peer gets a new capability for the rest. Both verify ownership, DNS and the connected address locally. Select intervals, probe timeouts and network placement only after measuring the two regions together.

Two successful checks count as one success. Two target failures count as one failure, using the peer result as the representative code. Disagreement and missing coverage count as gaps and interrupt both streaks. A failed ownership or safety check suspends the target. The manager's recent checks show both regional outcomes including a missing peer. The public aggregate receives only the single global outcome. To revert, stop both workers, allow their leases to expire and restart with regional mode off.

## Local verification

Use the [PostgreSQL and PostgREST prerequisites](PHASE_1.md) and [Chrome fixture setup](PHASE_3.md), Node 24 and OpenSSL. Run each command separately. The fixtures use disposable databases, synthetic accounts, local mail and HTTPS receivers and temporary keys.

```sh
node scripts/test-phase35-postgres.mjs
node scripts/test-delivery-local.mjs
node scripts/test-status-local.mjs
node scripts/benchmark-status-local.mjs
node scripts/test-status-browser.mjs v1
node scripts/test-status-browser.mjs v2
node scripts/test-status-browser.mjs community
node scripts/test-status-browser.mjs public
node scripts/test-platform-local.mjs
npm -w @webpulse/status-worker test
openspec validate add-webpulse-status --strict
```

### Evidence against the architecture checklist

- **Storage and upgrades.** Seven Cloud migrations from `20261222090000` through `20261222090600`, the Cloud bootstrap and shared database types cover private delivery data, consent, dispatch, administration, incident reviews, domain bindings and regional results. All 48 disposable PostgreSQL 17.12 tests passed across Community, fresh Cloud and upgraded Cloud. The fixture compared schema definitions, indexes, policies, constraints and worker function grants. It exercised revocation under lock, tenant and channel uniqueness, denial of direct subscriber and job reads, legacy accounting and session preservation. Community has no Status tables.
- **Delivery and rollback.** The Express and PostgREST exercise covered generic responses, rate limits, token scope, expiry, replay, encryption, opt-out during retry, preferences, private drafts and approved timeline order. The HTTP sink returned explicit temporary failure, permanent rejection and success, and closed a connection after receiving a message. Retries reused the ID and stopped after four attempts. Uncertain acceptance and abandoned leases entered review. A superseded claim could not acknowledge a job. Withdrawal between claim and payload access suppressed delivery. With notifications disabled, public reads survived and both pending IDs remained unchanged. Two independent restricted dispatcher processes then delivered each ID exactly once. This rehearsed an application rollback with the additive schema retained.
- **Optional features.** Local DNS fixtures exercised domain conflicts, withdrawal, reassignment, renewal, expired proof and TLS routing controls. Simulated primary and peer runs exercised agreement, disagreement, missing coverage and immediate suspension after lost proof. A loopback HTTPS receiver using a temporary certificate and SQLite inbox rejected replay. The same verifier rejected tampering and stale signatures. Mixed private DNS, lost ownership and revoked authorization after TLS setup produced no HTTP request.
- **API and browser regression.** The Status API fixture and both edition access suites passed. Chrome exercised separate V1 and V2 management, masked delivery controls, a private incident review, navigation and access denial at 1440 and 390 pixels. Community hid Status. The public run covered desktop and mobile layouts, accessibility checks and an email journey from signup to confirmation, an approved message and opt-out. Both dashboards keep their own implementation. The public gateway serves the consent client without database credentials.
- **Backlog and outage.** Three 64-check waves at 300, 60 and 30 second intervals drained in 17.40, 17.14 and 17.22 seconds respectively, with four peak connections and zero waiters. These are local simulated timings. The simultaneous API, database and customer worker outage exercise verified fresh desktop and mobile visitors, independent alerting, operator reporting, lost heartbeat, recovery and unchanged data across 54 public tables.
- **Workspace checks.** Workspace and example environment validation, syntax, migration checks, tracker build, lint, type checks and applicable workspace builds passed. Tests passed for server (139 per edition), worker (12), status site (5), V1 (31), V2 (23), marketing (41), tracker (21), types (5), constants (6) and utilities (19). Optimized builds met all three frontend budgets. Chrome smoke tests exercised existing login, pricing, docs and tracker paths.

### Findings and release holds

Rootless Buildah built the public status image from the cached Node 24 Alpine base with pulls disabled. The local image tag is `localhost/wp-status-web:phase5`.

Initial browser checks exposed same-tab fragment handling and ambiguous dashboard selectors. The consent client now clears each incoming fragment, including a second link in the same tab. A review found a withdrawal window during webhook network setup. The dispatcher rechecks the leased payload before connection and again before writing signed bytes. Initial frontend runs used a test-mode build and inconsistent loopback origins. Optimized local builds and tests with the expected origins passed. Concurrent suites hit host memory limits. The worker typecheck, benchmark and V1 journey passed when repeated separately.

The [architecture gates](ARCHITECTURE.md#verification-and-release-gates) remain open for distributed Docker acceptance, OS-level egress isolation and production capacity validation. This host lacked the local Docker daemon required by `scripts/acceptance/run.sh`. Separate local dispatcher processes and simulated DNS do not establish full-stack restart, Redis failover or kernel firewall behavior. No external mail delivery, real DNS changes, public certificates, geographically separate regions, physical devices or hosted restore were tested. Provider idempotency, retention, backups, contact-key rotation and independent infrastructure still require operator review. Preview, release, migration, DNS, billing and deployment holds remain in force.
