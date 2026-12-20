# Production Release Checklist

**Status:** **HOLD — DO NOT RELEASE WITHOUT EXPLICIT OWNER APPROVAL**

## Pre-Release Gates (Require Owner Approval)

- [ ] Explicit owner approval for Git push/merge from `feat/dual-deployment-phase1-config` → `development` → `main`.
- [ ] Review all uncommitted diffs (including `email.service.js`, `payment.controller.js`, and `billing-policy.test.js`).
- [ ] Confirm GitHub CI, security scans, and CodeQL pass on the exact release commit.
- [ ] Confirm Vercel project aliases and previous ready deployment IDs are recorded before promotion.
- [ ] Confirm production billing stays disabled (`BILLING_ENABLED=false`, `BILLING_HOLD=true`).

## Database Repair Gate (`brjltpxgthgjiaufycvc`)

- [ ] Take a restorable full backup of production Supabase and verify restore into an isolated database.
- [ ] Record pre-migration row counts and sums for `usages` (by `project_id`, `month`), `counters`, `user_sessions`, and `payments`.
- [ ] Check for foreign keys referencing `usages.id`, orphaned `usages` rows, unexpected null keys, and duplicate `counters`.
- [ ] Rehearse `supabase/migrations/20261219101752_reconcile_legacy_accounting.sql` inside a single transaction on the restored copy.
- [ ] Rehearse `20261220070800_revoke_sessions_on_password_change.sql` separately on the restored copy. Confirm only changed password hashes revoke sessions and reset tokens, and that a failed revocation rolls back the password update. Existing sessions must remain unchanged on installation.
- [ ] Verify post-migration totals match pre-migration totals, duplicates are archived in `usage_merge_history` (RLS enabled, app grants revoked), and PostgREST schema cache reloads (`NOTIFY pgrst, 'reload schema'`).
- [ ] Run read-only catalog checks from `scripts/acceptance/permissions.sql`.
- [ ] Only after explicit owner approval, apply `20261219101752_reconcile_legacy_accounting.sql` during an approved write pause.
- [ ] Obtain explicit approval for the password trigger migration before applying it. Verify the trigger and grant boundaries on the target revision.

## Rollout Order (Only After Approval)

1. `webpulse-api` (`packages/server`) — verify `/health`, `/api/v1/meta`, auth 401/403, CORS, and Socket.IO.
2. `webpulse-v1` (`packages/web-v1`) — verify login, project loading, usage counts, and held billing UI.
3. `webpulse-beta` (`packages/web-v2`) — verify beta gate, shared analytics, and navigation.
4. `webpulse-site` (`packages/marketing`) — verify pricing, docs, and CDN `/tracker.js` delivery.

## Rollback & Recovery Procedure

1. Stop promotion immediately on failed health checks, access leaks, mismatched usage totals, failed tracking, or unexpected billing behavior.
2. Keep billing held.
3. Restore previous compatible frontend Vercel aliases first, then `webpulse-api` if needed.
4. For database issues, roll back before commit if still in transaction; after commit, prefer a reviewed forward repair or isolated restore with write reconciliation. Never drop tables or overwrite newer sessions/payments.

## Items Requiring Owner Approval

- Adding `http://localhost:5175` to the default Google OAuth client (if not using the local override).
- Executing `20261219101752_reconcile_legacy_accounting.sql` on `brjltpxgthgjiaufycvc`.
- Installing `20261220070800_revoke_sessions_on_password_change.sql` after rehearsal.
- Any push, PR merge, Vercel promotion, or removal of deployment/billing holds.
- Personal mailbox delivery test and public test domain DNS verification.
