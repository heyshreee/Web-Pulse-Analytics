# WebPulse Status • Proposed architecture

**Phase 0 design for review** · [Audit and local baseline](IMPLEMENTATION_AUDIT.md) · [OpenSpec proposal](../../openspec/changes/archive/2026-12-22-add-webpulse-status/proposal.md)

WebPulse and its customers can share probe logic, state transitions and the public page renderer. They need independent operational paths. A first-time visitor must be able to read a new WebPulse outage update while the API, the primary database and the customer worker are offline.

## Service boundaries

```mermaid
flowchart TB
  subgraph Customer["Customer status"]
    D["V1 or eligible V2"] --> API["Express Status module"]
    API --> DB[("Cloud status tables")]
    W["Persistent scheduler and result writer"] --> DB
    W --> P["Isolated HTTP probes"]
    W --> N["Notification dispatcher"]
    C["Public customer page"] --> G["Same-origin public gateway"]
    G --> API
  end
  subgraph Platform["Independent WebPulse status"]
    O["Operator console"] --> S["External observer and incident service"]
    S --> A["Independent operator alerts"]
    S --> J[("Independent journal and snapshots")]
    J --> F["Public platform origin"]
    H["Separate heartbeat watcher"] --> A
  end
  S -. "read-only observations" .-> T["Monitored WebPulse endpoints"]
```

| Proposed location | Responsibility |
| --- | --- |
| `packages/server/src/modules/status/` | Routers mounted from `src/routes/v1/index.js`, validators, policies, controllers, services and repositories. Customer requests use existing sessions and server-only Supabase access. Neither API runtime starts a worker. |
| `packages/status-worker/` | Separately supervised scheduler, isolated probe executors, result processing, rollups and delivery. Run as separate processes with distinct privileges. Share pure state transitions between customer and platform deployments. |
| `packages/status-web/` | Standalone public renderer. The root at the proposed `status.webpulseanalytics.tech` serves WebPulse. Customer routes use `/p/:slug` with a separate data path. Serve static assets locally, with no dashboard, tracking script, login or analytics API dependency on the platform route. |
| `packages/web-v1` and `packages/web-v2` | Separate lazy routes under `/dashboard/status` in each app. Use the existing client, deployment and surface checks. Keep changes behind a disabled-by-default flag. Share only pure contracts and utilities. |

### Authority and visibility

Customer pages belong to **Cloud organizations**. No synthetic tenant, automatic analytics access or Community schema change. The server accepts the organization ID as a selector, derives the actor from the validated session, and resolves each child through its actual ancestors. Never infer access from a slug, email, ID shape, socket room, project association or previous membership.

| Current authority | Proposed access |
| --- | --- |
| Organization owner or active admin | Page configuration, publication, monitors, incidents, maintenance, private notes and subscriber administration. Show masked delivery summaries by default. Verify the owner against both owner ID and active role. |
| Active member or viewer | Read-only organization summaries without raw targets, subscriber data or private notes |
| Pending, removed or unrelated user | No management access. Unknown and foreign IDs produce the same 404. |
| Public visitor | Only published projections and scoped subscription actions |
| WebPulse operator | Separate owner-controlled platform identity and audit trail, reachable independently of WebPulse login. Tenant roles grant no operator rights. |

For writes, lock the organization before reading active membership again, then lock the page and relevant children in stable order. Enforce constraints, quota and sanitized audit records within the same transaction. The existing actor's surface access and the organization's resource budget are separate checks. Proposed budget source is the organization owner's current entitlement, with a controlled fixture policy locally. Recheck at scheduling time. Fail closed when unavailable. Validate costs and ownership policy before enabling commercial limits. Never route activation through payments.

## Proposed API contract

Paths below are relative to `/api/v1` unless labeled otherwise. All are future additions. Mount private routes behind edition and feature gates, dashboard IP limiter, auth, plan limiter and surface access. Keep CSRF including `X-Requested-With` on cookie writes. Use exact input fields, UUIDs, UTC timestamps, existing body limits and bounded text. Reject arbitrary HTML, credentials and unknown keys.

| Prefix | Methods and resources |
| --- | --- |
| `/status` | GET and POST `/pages` with organization selector, GET/PATCH/DELETE `/pages/:id`, POST `/pages/:id/publish` and `/pages/:id/unpublish`. Delete archives and disables dependent work. |
| `/status` | GET/POST `/pages/:id/components`, GET/PATCH/DELETE `/components/:id`, GET `/pages/:id/monitors`, POST `/monitors` with component ID, GET/PATCH/DELETE `/monitors/:id`, POST `/monitors/:id/verify`, GET `/monitors/:id/checks` |
| `/status` | GET `/pages/:id/incidents`, POST `/incidents` with page ID, GET/PATCH `/incidents/:id`, POST `/incidents/:id/updates`, GET/POST `/pages/:id/maintenance`, PATCH/DELETE `/maintenance/:id` |
| `/status` | GET `/pages/:id/subscribers` and `/pages/:id/notifications`, DELETE `/subscribers/:id`. Managers can remove an address but cannot grant consent. |
| `/public/status/:slug` | GET the summary, `/components`, `/history`, `/incidents` and `/maintenance`. POST `/subscribe`, `/verify` and `/unsubscribe` only once notifications are enabled. |
| Independent status origin | GET `/api/v1/platform/status` from the external snapshot store. A separate restricted operator service manages platform incidents, maintenance and classification. No customer slug selects this path. |

Return `{success:true,data,meta?}` for JSON success, 201 for creation and 202 for generic subscription acceptance. Use `asyncHandler`, `AppError` and the existing error chain with `{success:false,error,code?,details?}` for new errors. Map validation to 400, session failure to 401, forbidden roles to 403, conflicts to 409, throttling to 429 and unavailable dependencies to 503. Sanitize provider errors before forwarding. Private responses use `private, no-store`. Bind opaque cursors to the authorized page, sort and range. Order by timestamp and ID, with a proposed 100-row maximum.

**Public delivery.** Use a same-origin gateway with a fixed upstream and allowed paths, verbs and headers. Reject foreign write origins, enforce request limits, strip cookies and authorization before proxying, set the required request header and preserve trusted client throttling. Keep public hosts out of credentialed dashboard CORS. Check parent-domain cookie scope and log redaction before adding a subdomain. Use an allowlist projection for page fields, approved branding, visible component aggregates, explicitly public messages and times. Recompute overall health from visible components only.

Cache immutable assets and projected data by page ID, publication revision, range and locale. Require current publication authorization on every customer read, including conditional requests. Increment the revision on visibility changes and purge prior keys. Prevent browser or intermediary reuse without validation. If authorization cannot be established, return unavailable. A current publication with old measurements can show labeled history. The platform path serves independent snapshots under its own freshness policy.

## Additive migration design

No migrations were created in Phase 0. Use new `YYYYMMDDHHMMSS_description.sql` files in `supabase/migrations/` and mirror each step in `development_full_schema.sql`, shared database declarations, runtime table names and tests. Keep Community separate. Use UUID keys, UTC `timestamptz` and explicit parent constraints. Each group below is a proposed migration unit.

| Phase and group | Tables, constraints and access paths |
| --- | --- |
| 1 · Pages and components | `public.status_pages` references organizations, with name, normalized unique slug, branding, publication revision and archive time. Index organization and publication. `status_components` stores page, display order and visibility. Index page and order. Reserve platform and infrastructure names. |
| 1 · Monitor configuration | `status_monitors` references a same-page component. Store validated target, verification expiry, interval, expected codes, timeout, enabled flag and version. Index component and active due time. No jobs before proof. |
| 1 · Operations | `status_incidents`, `status_incident_updates`, `status_maintenance` and component association tables. Composite foreign keys enforce same-page links. Index page, state and time. Use unique incident sequence numbers, a partial unique active automatic fault key and valid window checks. Separate public text from internal notes. |
| 2 · Execution | `status_jobs` has a unique monitor/scheduled-slot key, lease generation, expiry, retry count and due index. `status_checks` stores one accepted observation per slot, with monitor/time index. `status_hourly_aggregates` and `status_daily_aggregates` have unique monitor/bucket keys and separate raw, adjusted and missing counts. |
| 5 · Delivery | `status_subscribers` stores protected addresses, page-scoped deduplication key, token digests, consent and revocation times. `status_notifications` is a transactional outbox with unique event/recipient/channel identity, attempts, next retry and sanitized provider state. Add verified webhook and hostname mappings separately. |

Enable RLS and explicit policies in the same migration for every table. Revoke public, anon and authenticated table and function access. Restrict server RPC execution, fully qualify objects and pin the search path. The server service role bypasses RLS, so enforce every actor and parent relationship inside the operation. For the scheduler use a dedicated least-privilege database role limited to vetted claim, completion and rollup functions. Restrict privileged functions to their designated callers and owners. Probe containers receive only a short-lived job capability and sanitized inputs. No Supabase service key leaves the server.

On organization removal, atomically withdraw content, invalidate leases and cancel outstanding sends. Exercise existing owner deletion cascades on disposable data. Define a deletion policy for private records and audit retention before enabling the foreign keys. Readers must reject stale publications even if purge delivery fails.

## Monitoring and incident lifecycle

1. **Authorize.** Require a time-limited DNS TXT challenge bound to the organization and exact host. Revalidate periodically and after edits. Project association alone proves nothing about target control. Restrict the MVP to HTTP and HTTPS on approved ports, using fixed GET requests without user-supplied headers, secrets, query strings or cookies.
2. **Schedule.** Atomically advance the next due time and insert the slot under a row lock. Use database UTC time for leases and a monotonic clock for latency. Claim bounded batches with skip-locked selection, per-tenant fairness, per-host caps and a global limit. Apply backpressure before pool exhaustion. Collapse missed slots into coverage gaps instead of replaying an outage as a burst.
3. **Probe.** Recheck authorization and version. Resolve all addresses before each attempt and reject the entire set on any non-public, malformed, private, loopback, link-local, reserved, mapped-unsafe or metadata destination. Pin the connection to a validated address, verify the peer, preserve the original hostname for TLS and certificate checks and disable redirects and ambient proxies. Enforce network-level egress restrictions separately. Bound DNS, connection, total elapsed time and response bytes. Discard response bodies. Policy and worker faults produce gaps and operator alerts.
4. **Commit.** Accept only a current lease and monitor generation. Persist one result per scheduled slot, update incident state and enqueue eligible public events in a transaction. Serialize per monitor in scheduled order. Retry infrastructure failures with bounded jitter and a deadline. Record a completed target failure immediately and wait for the next scheduled slot. On shutdown stop claims and drain with a deadline. Expired leases are reclaimable. Monitor heartbeat age, oldest due job, pool pressure, blocked requests, missing slots and dead letters.
5. **Classify.** Proposed fixture defaults are one failure for suspicion, two for a degraded candidate, three to open and two consecutive successes to resolve. Gaps reset streaks. A partial unique key prevents duplicate open automatic incidents. Preserve manually managed incidents. Keep a stable sequence for Investigating, Identified, Monitoring and Resolved updates with Minor, Major or Critical severity. Publish only approved text, timestamps, affected public components and approved postmortems.

**Accounting.** Use predeclared UTC maintenance windows with inclusive start and exclusive end, scoped to affected components. Continue checks, suppress new automatic openings and reset affected streaks at the boundary. Keep prior incidents visible. Raw availability is 100 × successful completed checks / eligible completed checks. Adjusted availability removes checks scheduled within the union of those windows from both counts. Timeouts and unexpected codes count as failures. Missing slots reduce coverage. Empty denominators display an em dash.

Roll up finalized slots by hour and day using idempotent replacement. Sum counts before dividing across periods. Propose 30 days of raw checks and at least 90 days of daily aggregates, pending cost and retention review. Expire only reconciled data in bounded batches. At a 60-second cadence, one monitor schedules 1,440 checks per day. Load-test 300, 60 and 30 seconds before assigning plan limits. Evaluate time partitioning against measured write volume and preserve global job uniqueness during partition rotation.

## Public experience and platform operations

The dashboard groups Overview, Status Pages, Components, Monitors, Incidents, Maintenance, Subscribers, Notifications, Appearance and Settings under one organization selector. Hide unavailable controls. Keep the compact dashboard shell, Editorial Noir public styling, keyboard focus, text status labels, tabular timestamps and mobile collapse. Public pages offer light and dark appearances, constrained colors and logos, SEO metadata, 30/60/90-day history, current and resolved incidents and last observation time. Never interpolate gaps or show healthy defaults.

Deploy the platform observer outside the analytics hosting, queue, database and login dependencies. It reads operator-controlled configuration, writes ordered snapshots and incident history to independent storage and sends operator alerts directly through a separate provider. Serve the platform shell and last verified snapshot from an independent origin. Use monotonic revisions and authenticated writes. A separate heartbeat watcher must alert if the observer stops. A stale snapshot retains its original timestamp and loses any current healthy claim. No snapshot means unknown.

| Component | Proposed evidence |
| --- | --- |
| Marketing, V1, V2 | External HTTP responses and expected public shell markers |
| API | Keep both legacy health contracts. Add restricted `GET /health/live` for the running process and `GET /health/ready` for bounded dependency checks with 200 or 503. No private diagnostic payload reaches the public page. |
| Authentication and database | Read-only dependency checks with narrowly scoped access. No user login or session mutation. Distinguish an unreachable diagnostic from a confirmed downstream outage. |
| Ingestion | Isolated synthetic validation and a dedicated sink outside analytics, quotas and customer data. Report limited coverage when durable ingestion cannot be confirmed. Never rely on tracker traffic. |
| Billing | Read-only configuration and webhook-handler readiness. An intentional billing hold is expected. Never initiate a transaction or send a payment webhook. |

Show Operational only with fresh healthy evidence for all required components. Distinguish Degraded Performance, Partial Outage, Major Outage and Under Maintenance. Prioritize confirmed outages over maintenance on other components. Use an audited, expiring operator override for known incidents and keep collecting observations. An independent operator must be able to issue and withdraw that override during a primary-system outage.

## Delivery and later increments

Verify subscriber consent with expiring single-use token digests. Use separate scoped unsubscribe tokens. Keep raw tokens out of URLs sent to the API and logs. Submit actions by POST, return generic responses and limit attempts. Protect addresses at rest and recheck consent, publication and message revision immediately before each send. Use provider idempotency keys, bounded exponential backoff and a terminal review queue for uncertain acknowledgements. Keep internal updates out of all messages.

For later webhooks, verify destination control, apply the same egress rules, encrypt signing material, sign the original bytes with timestamp and event identity and exercise invalid signature, expiry and replay rejection with a local receiver. For custom domains, prove ownership before binding, revalidate, require TLS and disable obsolete mappings. For regional monitoring, record region separately and test a quorum rule before changing incident classification. Certificate expiry, DNS record checks, TCP and synthetic workflows require subsequent designs. DNS proof and HTTPS certificate validation remain mandatory for applicable MVP targets.

## Verification and release gates

**Local integration, before preview**

- [ ] Rehearse clean Cloud bootstrap and upgrade with organization prerequisites in isolated PostgreSQL 17. Compare grants, policies, indexes, role restrictions and parent constraints. Preserve seeded existing projects, sessions and usage. Verify Community still boots.
- [ ] Exercise revoked and concurrent membership changes, private and public access, SSRF controls in a denied-egress sandbox, worker crash/replay, quota and clock boundaries, backlog, connection exhaustion, data cleanup and notification failures.
- [ ] Run workspace gates, both server modes, tracker, V1, V2 and marketing regressions, browser journeys, distributed acceptance and full diff review. Record failures and untested behavior separately. Stop on unresolved security or integrity defects.

**Preview, only with explicit authorization**

- [ ] Use isolated origins, host-only cookies, disposable local or isolated self-managed test data, test credentials and mail sinks. No production secrets, hosted production database access or financial transactions.
- [ ] Verify publication withdrawal through cache, light/dark accessible layouts, permissions and approved target checks. Exercise simultaneous API/database/worker loss with a fresh browser and capture independent alert, operator update, stale feed and recovery evidence.

**Production, separate owner decisions**

- [ ] Keep holds active. Confirm hosting, independent failure domains, DNS authority, TLS, cookie containment, outbound restrictions, retention and capacity. Obtain separate approvals for hosting and DNS. Preserve the four active projects, legacy deployments and portfolio.
- [ ] Require push approval and PR review into development. For release use a development-to-main PR, exact-revision CI, security and CodeQL. Record current Git SHAs, deployment IDs, aliases, prior ready versions, backup and verified restore evidence.
- [ ] Obtain distinct merge, migration, deployment and rollback authorizations. Rehearse the precise migration set first. Stage with features off, verify diagnostics and independent reporting, then enable by cohort only within approved scope. Compare aliases and production health afterward. Keep billing disabled.

**Rollback, subject to authorization.** Freeze new dispatch and claims, disable affected features, invalidate leases and publication caches, and preserve the journal and unsent records for reconciliation. Restore only affected services to previously verified versions. Keep independent incident communication available. Retain additive tables and data, use forward fixes for schema issues and verify existing analytics, sessions and tracking before closing the incident.
