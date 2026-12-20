# Dual-deployment release runbook

**BLOCKED.** This candidate is local. Obtain explicit owner approval before pushing, merging or deploying. Keep deployment and billing holds in place.

## Changes to communicate

Community operators can build with independent dashboard, tracker, marketing and API origins. Cloud pricing follows the five public plans. Nano is the free tier. Public purchase actions require positive server capabilities. Project lists now distinguish ownership from active membership. Existing Cloud installations require the discovery migration before the corresponding API.

## Before any release

1. Record the exact reviewed source revision, untracked files, dependency lockfile and test evidence. Exclude credentials, logs, browser fixtures containing customer data and build output. Review any local stash separately. Do not apply it over current work.
2. Obtain owner approval for Git operations. Follow the development branch review path and the separate development-to-main release path. Require CI, security and CodeQL results for the exact revision. Keep deployment holds and ruleset ownership intact.
3. Inventory current and previous ready deployment IDs, aliases, environment variable names, runtime regions and cleanup ownership. Never record secret values. Keep the persistent listener and Functions entry point separate. The Functions runtime requires external cleanup, shared rate limits and distributed sockets.
4. Require a restorable database backup and a separate media backup. Record row counts for users, sessions, projects, memberships, tracking aliases, event usage and billing ledgers. Restore to an isolated database and compare before any approved migration. Confirm how writes after the backup will be reconciled.

## Database sequence

For a fresh installation choose one bootstrap schema. Community uses `supabase/community_core_schema.sql`. Cloud uses `supabase/development_full_schema.sql` for a disposable fresh database. Never layer the two schemas or replay changes already in the bootstrap.

For an existing database compare the migration ledger, checksums, installed functions and table definitions with the checkout. The disposable upgrade test begins at the pre-Phase-3 Cloud baseline. Verify earlier prerequisites, including tracking aliases, restricted functions and DNS revalidation, before considering these files in order.

| Migration under supabase/migrations | Verification |
| --- | --- |
| 20261218000003_dual_deployment_and_promotions.sql | Commercial tables, policies and user overrides |
| 20261218000004_phase35_integrity.sql | Atomic creation, usage, retention and role restrictions |
| 20261218000005_checkout_quotes.sql | Quote and order bindings |
| 20261218000006_promotion_reservations.sql | Expiry, capture evidence, retry and replay |
| 20261218000007_cloud_admin.sql | Platform permissions and atomic audit |
| 20261218000008_shared_project_discovery.sql | Service-only discovery, membership revocation and owned counts |
| 20261218000009_atomic_project_access.sql | Service-only invitation transitions, seat reservation and atomic key rotation |
| 20261219000001_server_access_permissions.sql | Remove browser-role grants on the six server-managed identity and project access tables |
| 20261219101752_reconcile_legacy_accounting.sql | Pending Cloud repair for project creation, owner detail, usage, counters and the Alpha usage ledger |
| 20261220070800_revoke_sessions_on_password_change.sql | Both editions. Verify no session mutation at install, revocation on password change, and rollback on a failed session write |

### Rehearse the pending Cloud repair

The migration ledger alone cannot prove that the original tables match the stored functions. Check actual columns, indexes and role grants. Use a restored, isolated copy for the following checks. The repository fixture reproduces the known differences with synthetic rows.

1. Record the sum of `views` and the number of rows per project and month, all counter values and session counts. Check for foreign keys referencing usage IDs, orphaned usage records, unexpected null keys and duplicate counters. Resolve these before rollout. Preserve a restorable backup.
2. Run the repair in a transaction during an approved write pause. The migration takes table locks. It retains the oldest usage ID per duplicate bucket, sums its views and archives every original row in that bucket in `usage_merge_history` with application access revoked and RLS enabled. The archive is only created if duplicates exist. A lock timeout, duplicate counter or failed constraint aborts the repair.
3. Compare all monthly totals and counter values. The reduction in usage rows must equal the sum of excess rows in the duplicate buckets. Verify session counts, plan limits, service grants and archive isolation. Confirm PostgREST has reloaded its schema. Rehearse project creation, owner detail, tracker ingestion, duplicate delivery and quota reads with local fixtures.
4. Roll back before commit if any comparison fails. After commit use a reviewed forward repair or an isolated restore with write reconciliation. Redeploying an older API cannot undo a data migration.

Apply only reviewed missing migrations to an explicitly approved target. Stop on schema drift, SQL failure or count discrepancies. Refresh the API schema cache and verify denial for anonymous and authenticated database roles. Existing Community installations need an individual schema comparison because the Cloud upgrade path introduces commercial tables. Never use seed, reset or historical migration edits for recovery.

For an existing Community or Cloud database, verify the tables and roles required by the atomic access migration before upgrading the API. The migration is included in both fresh schemas. Verify that only the service role among application roles can execute `transition_project_invitation` and `rotate_project_api_key`. Coordinate the socket server update across instances and reconnect clients. Earlier versions used a shared project room and separate database writes.

### Cloud checks before traffic cutover

Check the authenticated project reference against `brjltpxgthgjiaufycvc`. Compare its ledger with the reviewed SQL before applying any missing files. Do not apply either bootstrap to an existing database. A deployment artifact can be prepared before the SQL update, but the API must have its required functions before serving requests. Retain the previous deployment and leave aliases unchanged during verification.

After the approved upgrade, run the catalog assertions in [permissions.sql](../../scripts/acceptance/permissions.sql) in a read-only transaction. Require the Cloud count of twelve protected tables and twelve function names. Inspect table and column grants, role membership and overloads if counts or checks differ. The synthetic role, fault and policy scripts are local fixtures only.

### Billing release boundary

`productionBillingReady` checks configuration only. It requires an explicit managed production tier and Cloud mode, the designated database origin, positive enablement, an explicit hold release and separate gateway and webhook secrets. The independent source lock remains closed. Neither a configuration change nor a passing fixture test authorizes charges. Before any separate activation review, verify the provider account and callback destination, reconcile outstanding orders and captures, and confirm the operator process for refunds and disputed payments. Never put provider credentials into browser builds or reports.

## Staging and production checkpoints

Use separate owner approvals for staging, production database writes, publication and promoting aliases. Preserve all four projects.

| Order | Project | Root | Checks before continuing |
| --- | --- | --- | --- |
| 1 | webpulse-api | packages/server | Health, readiness, metadata, session revocation, permission checks, CORS, Socket.IO and held billing |
| 2 | webpulse-v1 | packages/web-v1 | Login, project discovery, quota counts, admin isolation and held checkout |
| 3 | webpulse-beta | packages/web-v2 | Beta gate, shared analytics, navigation and return links |
| 4 | webpulse-site | packages/marketing | Pricing, help, developer snippets, portal redirects and JavaScript tracker response |

Inspect DNS, TLS, redirects, response headers, aliases and errors before and after each approved change. Compare cold and warm timings in the same region with sample counts, p50 and p95. Separate DNS, TCP and TLS from application time. Validate the scheduler configuration without triggering live cleanup. Use test accounts and isolated fixtures for writes.

## Rollback and billing

Stop promotion for failed health checks, access leaks, changed usage totals, missing data, failed tracking or unexpected billing actions. Keep billing held. Restore previous compatible frontend aliases first, then the API if needed. Prefer a forward database repair. Do not drop tables or restore over newer payments or sessions. Require owner review of the recovery point, reconcile later writes and verify counts again.

For captured payments preserve evidence and use the [reconciliation procedure](../phase-4-5-reconciliation.md). Check stale reservations, duplicate deliveries, refund state and audit entries without resubmitting a charge. A future live billing release requires a separately reviewed code change, provider verification, monitoring, reconciliation rehearsal and explicit owner authorization.
