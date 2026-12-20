# Production cutover plan and approval checklist

**Status:** **HOLD — DO NOT RELEASE WITHOUT EXPLICIT OWNER APPROVAL**

The [production snapshot rehearsal](final-release-readiness.md#production-snapshot-rehearsal) passed for application revision `8c900780a4a8af53a468e68578f4e3881db005d8`. Production still uses the legacy schema. Git integration and the isolated rehearsal were authorized. All operational approvals below remain open.

## Owner decisions

Record the approver, operator, UTC start and end, exact main SHA, project, permitted actions and rollback authority in the release record. Capture each decision explicitly. Stop at the first missing decision or expired window.

| Owner | Approval required |
| --- | --- |
| Service and database owners | Pause production writes, drain in-flight work, capture a fresh encrypted backup and baseline, and resume only after reconciliation. Agree on how to buffer or reject writes and handle missed tracking events before the pause. |
| Database owner | Apply and commit only `20261219101752_reconcile_legacy_accounting.sql` on `brjltpxgthgjiaufycvc` after the recovery check. |
| Database owner | Separately apply and commit `20261220070800_revoke_sessions_on_password_change.sql` on that project after accounting passes. |
| Release owner | Authorize the specific GitHub and Vercel hold changes needed for this SHA, builds, staged alias promotions and rollback to the recorded compatible IDs. Keep unrelated holds, rulesets and legacy projects intact. |
| Billing owner | Separate future decision covering the source lock, configuration, live credentials and webhook readiness. Keep billing disabled throughout this release. |

## Before the window

- [ ] Confirm the clean release tree matches the rehearsed application and migration files. Review any intervening changes and repeat affected checks.
- [ ] Confirm GitHub CI, security scans, and CodeQL pass on the exact release commit.
- [ ] Confirm Vercel project aliases and previous ready deployment IDs are recorded before promotion.
- [ ] Confirm production billing stays disabled (`BILLING_ENABLED=false`, `BILLING_HOLD=true`).
- [ ] Verify recovery access under the original Windows profile and the encrypted backup checksum. Confirm the recovery operator can restore without external network access. Stop if the backup or key is unavailable.
- [ ] Check both migration SHA-256 values against the rehearsed files in order.
  - Accounting `f6f0755eebb2efece4609aa9d0f1ec9215499a259c0ad64b989db73a996563d6`
  - Password trigger `629345356212a34f38bc73d2c6e35406325122be2188c92a47f5bd066a273a4f`

## Database Repair Gate (`brjltpxgthgjiaufycvc`)

- [ ] Under the approved pause, drain both API runtimes, ingestion, auth writes, callbacks, workers and scheduled writers. Verify stable totals and no active writers. Abort on drift or an unaccounted writer.
- [ ] Take a fresh restorable logical backup and verify its checksum and restore into an isolated database. Keep recovery material and row-level evidence private.
- [ ] Record pre-migration row counts and sums for `usages` (by `project_id`, `month`), `counters`, `user_sessions`, and `payments`.
- [ ] Check for foreign keys referencing `usages.id`, orphaned `usages` rows, unexpected null keys, and duplicate `counters`.
- [ ] Rehearse `supabase/migrations/20261219101752_reconcile_legacy_accounting.sql` inside a single transaction on the restored copy.
- [ ] Rehearse `20261220070800_revoke_sessions_on_password_change.sql` separately on the restored copy. Confirm only changed password hashes revoke sessions and reset tokens, and that a failed revocation rolls back the password update. Existing sessions must remain unchanged on installation.
- [ ] Have the approved operator run accounting manually in one production transaction with the migration's five-second lock timeout. Before commit, verify one row per project/month, both usage fields equal the original sum, counters match, and every duplicate including the survivor is archived under RLS without app grants. Roll back on any mismatch. After commit verify PostgREST exposes the new columns through a read-only request.
- [ ] With separate approval run the trigger migration manually in its own transaction. Before commit verify trigger definition, permissions and unchanged session and payment rows. Keep password, ingestion and payment write tests isolated.
- [ ] Run `scripts/acceptance/permissions.sql`, repeat the baseline comparisons and record the results. Resume writes under the agreed authority only after the service owner confirms compatibility. Monitor actual traffic and delayed callbacks. Stop on unexplained differences.

## Rollout Order (Only After Approval)

Record the candidate deployment ID and current ready rollback ID for each project. Promote one project at a time and verify its aliases and runtime logs before continuing. Use authorized sessions and read-only checks. Compare error rates, latency and passive ingestion against the pre-window baseline.

1. `webpulse-api` (`packages/server`) — verify `/health`, `/api/v1/meta`, auth 401/403, CORS, and Socket.IO.
2. `webpulse-v1` (`packages/web-v1`) — verify login, project loading, usage counts, and held billing UI.
3. `webpulse-beta` (`packages/web-v2`) — verify beta gate, shared analytics, and navigation.
4. `webpulse-site` (`packages/marketing`) — verify pricing, docs, and CDN `/tracker.js` delivery.

Confirm `api`, `app`, `beta`, apex, `www` and `cdn` under `webpulseanalytics.tech` resolve to the intended ready deployments. Restore temporary deployment holds and record final IDs, health results, billing state and owner sign-off.

## Rollback & Recovery Procedure

1. Stop promotion immediately on failed health checks, access leaks, mismatched usage totals, failed tracking, or unexpected billing behavior.
2. Keep billing held.
3. Restore previous compatible frontend Vercel aliases first, then `webpulse-api` if needed.
4. For database issues, roll back before commit if still in transaction; after commit, prefer a reviewed forward repair or isolated restore with write reconciliation. Never drop tables or overwrite newer sessions/payments.

## Separate verification permissions

- Adding `http://localhost:5175` to the default Google OAuth client (if not using the local override).
- Personal mailbox delivery test and public test domain DNS verification.
