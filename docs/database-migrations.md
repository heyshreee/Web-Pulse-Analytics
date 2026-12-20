# Database installation and upgrades

| Target | Empty PostgreSQL 17 database only |
| --- | --- |
| Community | [Core schema](../supabase/community_core_schema.sql) with local service roles and PostgREST |
| Disposable Cloud | [Full development schema](../supabase/development_full_schema.sql) with commercial tables |

Choose one installation path. When the [self-host stack](self-host-mode.md) initializes its new volume, skip manual bootstrap. For a separately managed stack follow [Community installation](deployment/community.md). Confirm required extensions, schemas, database roles and API routing before sign-in.

## Existing installations

1. Record the release revision, database version, migration ledger and actual schema. Compare column definitions, indexes, function signatures, trigger definitions, RLS and grants. A matching filename alone does not prove equivalent behavior.
2. Take a [recoverable backup](backup-restore.md). Restore in isolation and run `npm run check:migrations` for static checks.
3. Read the [migration sequence](deployment/dual-release.md) and inspect [pending SQL](../supabase/migrations/). Apply only missing, edition-compatible changes in timestamp order to the restored copy. Cloud commercial migrations can require tables absent from Community. Stop on drift. Never edit applied files.
4. Reload the local PostgREST schema cache. Verify project discovery, denied access, usage sums by project and month, member counts and account sessions. Test password change revocation on synthetic accounts. Verify Cloud payment totals and idempotency separately.
5. Rehearse recovery before scheduling an upgrade. Preserve writes made since the snapshot. A production write pause, each migration and resuming writes require explicit authorization. CI and application startup must never run production migrations.
