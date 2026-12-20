# Backup, Restore & Resilience Status

**20 December 2026** — [Container restart and persistence](../local-container-acceptance.md) passed across Community, Cloud and upgraded Cloud in one uninterrupted run. All three local fixtures passed the failed-revocation rollback check. The [production snapshot rehearsal](final-release-readiness.md#production-snapshot-rehearsal) also passed. The encrypted backup depends on the original Windows profile and local recovery tools. There is no independent off-machine copy. Confirm access and refresh the snapshot at [cutover](production-release-checklist.md).

**Disposable restore — PASS.** PostgreSQL 18.3 under WSL passed three tests at 08:05:35–08:05:41 UTC. Both fresh editions were dumped and restored to new databases. The suite compared schema, counts, constraints, indexes, policies and grants, then checked session lookup, project discovery, event ingestion and permission isolation. The restored session was active before a password change and revoked afterward. See `wp-rc20/restore.log`.

**Live Redis — PASS.** At 08:06:32.716 UTC Redis 8.0.5 PID 561 stopped. Workers 567 and 581 returned 503 LIMIT_STORE_UNAVAILABLE on the API and ingestion paths. PID 599 started at 08:06:35.542. Distributed counters, 204 then 429 limits and cross-node Socket.IO delivery passed before and after recovery on the same clients. The connection errors in the outage interval were expected. The replacement process stopped during cleanup at 08:06:38.171. See `wp-rc20/redis.log`.

## Historical Docker environment on 19 December
- WSL distribution `Ubuntu-26.04` booted (`WSL 3.0.5.0`, `Kernel 6.18.58.1-1`), root execution available (`uid=0`), `6999 MB` RAM available inside WSL.
- Unpacked binaries confirmed present at:
  - `/home/heyshreee/wp-local-65-8/usr/bin/docker`
  - `/home/heyshreee/wp-local-65-8/usr/bin/dockerd`
  - `/home/heyshreee/wp-local-65-8/accept/usr/lib/x86_64-linux-gnu/xtables/`
- **Safety hold in this session:** Windows host free virtual commit charge dropped to `656 MB`; starting `dockerd`, pulling 4 base images, and building 3 workspace images in parallel risk crashing the host. No daemon was started.

## Historical Evidence Verified Read-Only
- Prior 11-container run log `/home/heyshreee/wp-local-65-8/accept/flow11.log` confirmed:
  - Fresh Community: 8/8 application checks passed.
  - Fresh Cloud: 8/8 application checks + isolated billing/webhook/receipt check passed.

## Required Pre-Production Backup & Recovery Steps
1. Take a full restorable backup of `brjltpxgthgjiaufycvc`.
2. Record row counts and sums for `usages` (by `project_id`, `month`), `counters`, `user_sessions`, and `payments`.
3. Restore into an isolated empty database and verify counts match.
4. Rehearse `supabase/migrations/20261219101752_reconcile_legacy_accounting.sql` in one transaction (`lock_timeout = 5s`).
5. Verify `usage_merge_history` contains every original duplicate row with RLS enabled and application grants revoked.
6. Rehearse `20261220070800_revoke_sessions_on_password_change.sql` in a separate transaction. Verify session preservation at installation, then test a synthetic password change and rollback of a failed session update on the isolated copy.
