# Tasks

Phases 0 through 5 are implemented locally. [Phases 6 through 10](../../../../docs/status/PHASES_6_10.md) record the distributed checks and isolated release rehearsals. See the [Phase 1 verification report](../../../../docs/status/PHASE_1.md), [worker runbook](../../../../docs/status/PHASE_2.md), [customer pages verification guide](../../../../docs/status/PHASE_3.md), [platform outage runbook](../../../../docs/status/PHASE_4.md) and [delivery verification guide](../../../../docs/status/PHASE_5.md). Record changed files, checks, failures, untested flows and remaining work at each exit. Stop on unresolved security or data-integrity defects. The [architecture](../../../../docs/status/ARCHITECTURE.md) contains the proposed contracts and approval gates.

## 0. Repository audit and architecture

- [x] 0.1 Read repository instructions, check branch ancestry against remote heads and create a dedicated branch. Record verified SHAs and starting conditions in [the audit](../../../../docs/status/IMPLEMENTATION_AUDIT.md).
- [x] 0.2 Trace Cloud organization roles, project access, sessions, RLS, migrations, API runtimes, dashboard contracts and release workflows. Verify findings against source paths cited in the audit.
- [x] 0.3 Establish the clean development baseline. Record local lint, type checks, tests, builds, browser smoke results, limitations and warnings in the audit.
- [x] 0.4 Design the API, migration sequence, safe monitoring, independent outage path and release controls. Verify the architecture covers both products and lists separate preview, production and rollback gates.

## 1. Database and backend foundation

- [x] 1.1 Extend the disposable PostgreSQL 17 upgrade fixture through Cloud organizations. Prove the same membership functions and grants exist on fresh and upgraded Cloud, with Community unaffected.
- [x] 1.2 Add the default-off Status module under server/src with Cloud, session, feature, surface, rate limit and CSRF enforcement. Test disabled, revoked, expired, wrong-surface and unauthenticated requests in both editions.
- [x] 1.3 Add forward-only page and component tables, scoped grants, RLS and atomic actor checks. Test direct browser-role denial, parent constraints, concurrent revocation, tenant deletion and rollback compatibility.
- [x] 1.4 Implement private page and component CRUD, archive, publication revisions and sanitized audit events. Test slug collisions, reserved names, viewer denial and foreign identifiers.
- [x] 1.5 Add monitor configuration storage, constrained CRUD and ownership challenge state. Test strict fields, quota races and expiration with all outbound probes disabled.
- [x] 1.6 Add incident, update, association and maintenance storage and APIs. Test manual transitions, ordered edits, cross-page links, private notes and invalid time ranges.
- [x] 1.7 Implement the published-only API, bounded cursors, cache revalidation and rate limits. Test drafts, withdrawal, old slugs, hidden component inference and private field exclusion.
- [x] 1.8 Mirror all schema increments in the Cloud bootstrap and shared types. Run static checks, disposable upgrade, fresh and Community tests and document verified request and response examples.

## 2. Independent monitoring and incident automation

- [x] 2.1 Register the worker workspace, scripts, lockfile, explicit workspace checks and CI coverage. Verify isolated startup, health, graceful shutdown and both existing API runtime tests.
- [x] 2.2 Add jobs, checks and restricted worker operations with matching bootstrap, grants, RLS and types. Prove a worker cannot modify page ownership or read subscribers in disposable PostgreSQL.
- [x] 2.3 Implement durable scheduling, bounded concurrency, lease recovery, version checks and retry deadlines. Simulate competing workers, duplicate results, clock drift, lost leases and a restart.
- [x] 2.4 Verify DNS ownership, suspend invalidated targets and implement pinned HTTP(S) connections within isolated egress controls. Test mixed addresses, reserved ranges, metadata denial, rebinding, redirects, TLS verification and credential rejection using local fixtures.
- [x] 2.5 Persist expected-code results, latency and sanitized failures. Test healthy, unreachable, slow and oversized responses and check history pagination without retaining bodies.
- [x] 2.6 Implement incident thresholds, deduplication, maintenance suppression and verified recovery. Test transient errors, sustained failures, gaps, late completions and preservation of manual incidents.
- [x] 2.7 Add hourly and daily rollups, raw and adjusted history, grants, types and bounded retention. Reconcile fixtures before and after cleanup including overlapping windows, partial days and empty coverage.
- [x] 2.8 Measure backlog, throughput, storage and connection pressure at the three candidate intervals. Document observed limits, worker alerts, safe restart and replay procedures before assigning quotas.

## 3. Customer pages and public website

- [x] 3.1 Add the standalone public workspace and narrow same-origin gateway. Verify workspace and container builds, cookie stripping, rate limits, untrusted origin rejection and absence of database credentials.
- [x] 3.2 Render branding, metadata, component and overall health, history, updates and maintenance. Test stale, empty and withdrawn pages through populated caches and check keyboard access, contrast, both themes and mobile layout.
- [x] 3.3 Add the V1 organization selector, overview, pages, appearance, settings, component and monitor controls. Verify private creation, ownership proof, allowed intervals, publication and withdrawal in a local browser.
- [x] 3.4 Add manual incident and maintenance management in V1. Verify public and internal text separation and preserve existing login, project, billing and analytics navigation.
- [x] 3.5 Implement the equivalent workflows within V2's own shell and client. Verify Beta denial, Community behavior, organization switching and the same publication journey independently.
- [x] 3.6 Document customer setup and visibility controls. Follow the guide against a clean fixture and run dashboard, marketing, tracker and public-site regressions.

## 4. WebPulse platform status

- [x] 4.1 Add restricted liveness and readiness diagnostics with bounded dependencies. Test independent process and dependency failures, redaction and both legacy health contracts.
- [x] 4.2 Configure platform-only monitoring for all eight components in an isolated environment. Verify ingestion uses an isolated sink and no analytics, account, payment or usage data changes.
- [x] 4.3 Add independent operator authorization, incident journal, manual overrides, snapshots and heartbeat alerts. Test tenant rejection, override expiry, stale feed and alert delivery to a local sink.
- [x] 4.4 Serve platform history and current incidents from independent storage. Test a fresh page load, operator update, alert and recovery with the primary API, database and customer worker simultaneously unavailable.
- [x] 4.5 Document the independent hosting requirements, proposed hostname and operator outage runbook. Record drill results and check cookie isolation without modifying DNS or existing projects.

## 5. Notifications and advanced capabilities

- [x] 5.1 Add protected subscriber and outbox storage, RLS, scoped grants, bootstrap and types. Test private address isolation and unique delivery identities across tenants and channels.
- [x] 5.2 Implement subscription, verification and unsubscribe with rate limits and generic responses. Test expiry, replay, address enumeration resistance and outstanding retry cancellation.
- [x] 5.3 Deliver approved openings, updates, recoveries and maintenance mail to a local sink. Test deduplication, bounded retries, unknown acknowledgements and sanitized terminal failures.
- [x] 5.4 Expose gated subscriber and delivery administration in both dashboards and public subscription controls. Verify read-only denial, consent enforcement and the documented end-to-end email flow.
- [x] 5.5 Add approved postmortems and maintenance announcements. Verify draft isolation, publication order and notification preferences with a fixture timeline.
- [x] 5.6 Add optional webhooks with verified destinations, encrypted credentials and signed deliveries. Prove invalid signatures, expired timestamps, replay and unsafe destinations are rejected by local tests.
- [x] 5.7 Add separately gated custom domains and regional checks. Document ownership renewal and quorum rules and test hostname withdrawal, reassignment and regional disagreement without live DNS changes.
- [x] 5.8 Repeat the full local integration matrix, disposable migration and rollback rehearsals, outage drill and diff review. Record actual evidence and unresolved release blockers against the architecture checklists.

## Workflow follow-up

- Preview requires explicit authorization, isolated infrastructure and a separate record of results.
- Push, merge, hosting, DNS, production migration, deployment and rollback remain separate owner decisions. Keep billing and deployment holds in effect.
