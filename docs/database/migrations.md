# WebPulse Analytics — Database Migrations & Reconciliation Guide

This document defines the chronological migration history, local Supabase CLI workflow, static guardrails (`scripts/check-migrations.mjs`), and the safe reconciliation procedure for the production Supabase project (`brjltpxgthgjiaufycvc`).

> **Policy:** Migrations under [`supabase/migrations/`](../../supabase/migrations/) are **never** auto-executed by CI/CD or release workflows. Never edit or squash already-applied historical migration files.

---

## 1. Chronological Migration History (15 Files)

| # | Migration File | Purpose |
| --- | --- | --- |
| 1 | `20261001000001_core_schema.sql` | `update_updated_at()`, `profiles`, `project_members`, `project_settings`; additive columns + backfills on pre-existing `projects` & `visitors` |
| 2 | `20261001000002_analytics_tables.sql` | `sessions`, `events`, `api_keys`, `alerts`, `alert_events`, `analytics_daily`; additive columns on `page_views` & `activity_logs` |
| 3 | `20261001000003_indexes.sql` | 14 core analytics and operational indexes |
| 4 | `20261001000004_analytics_functions.sql` | 11 `jsonb` analytics aggregation RPC functions |
| 5 | `20261001000005_rls_security.sql` | `has_project_access(uuid)`, enables RLS & baseline policies on 14 tables |
| 6 | `20261008000001_fix_security_and_performance_linter.sql` | Enables RLS across 19 tables, adds 6 FK covering indexes, defines `increment_project_counter`, hardens `search_path = ''` & InitPlan `(SELECT auth.uid())` policies |
| 7 | `20261020000001_user_sessions.sql` | Creates `user_sessions` table, indexes, and RLS policies for revocable JWTs |
| 8 | `20261124000001_update_subscription_plans.sql` | Upserts 5 plan tiers (`nano`..`enterprise`) using legacy `price`/`visitor_limit` column names |
| 9 | `20261128000001_nano_plan_entitlements.sql` | Extends `plans` & `usages` (live column set), deduplicates `(project_id, month)`, creates `project_origins`, `ingested_events`, `shared_reports`, and quota/retention RPCs |
| 10 | `20261129000001_lite_plan_entitlements.sql` | Updates `lite` plan row, adds `projects.archived_at`, creates `project_invitations`, adds 4 composite filter indexes |
| 11 | `20261130000001_max_plan_entitlements.sql` | Updates `max` plan limits/access, adds `'analyst'` role checks, `users.alpha_*`, `alpha_feature_usage`, `webhooks`, `webhook_deliveries`, `scheduled_reports`, `custom_dashboards`, `audit_logs.target` & `REVOKE` |
| 12 | `20261130000002_update_users_plan_check.sql` | Updates `users_plan_check` CHECK constraint to permit legacy + canonical plan IDs |
| 13 | `20261210000001_reconcile_schema_and_pinning.sql` | Additive reconciliation: `pgcrypto` in `extensions`, `projects.is_pinned` `NOT NULL DEFAULT false` + index, missing runtime columns across `projects`/`users`/`visitors`/`page_views`/`notifications`/`activity_logs`/`audit_logs`, `visitors_session_id_key`, duplicate `audit_logs` policy cleanup, and `max` plan `features`/`description` sync |
| 14 | `20261215000100_apply_captured_payment.sql` | Records a captured payment and updates the plan atomically, with duplicate protection. |
| 15 | `20261215230000_payments_rls.sql` | Enables payment RLS, revokes browser grants and permits the server service role. |

---

## 2. Supporting Database Files

- [`supabase/config.toml`](../../supabase/config.toml): Local Supabase CLI config aligned to PostgreSQL `17`, `extensions` search path, Studio/Auth local ports, and `./seed.sql`.
- [`supabase/seed.sql`](../../supabase/seed.sql): **Local/dev `supabase db reset` ONLY.** Idempotently seeds the 5 canonical `public.plans` rows (`ON CONFLICT (id) DO NOTHING`) matching [`packages/server/src/config/plans.js`](../../packages/server/src/config/plans.js). **NEVER execute on production.**
- [`supabase/development_full_schema.sql`](../../supabase/development_full_schema.sql): Idempotent local fresh-database bootstrap script containing all 11 pre-existing base tables (`users`, `plans`, `projects`, `visitors`, `page_views`, `counters`, `usages`, `payments`, `activity_logs`, `audit_logs`, `notifications`) plus all reconciled objects through `20261210000001`.

---

## 3. Local vs Production Workflows

### Local Development (Fresh Postgres 17)
Because the original 11 base tables were created manually in the Supabase Dashboard before `20261001000001_core_schema.sql`, `supabase/migrations/` alone cannot initialize an empty database unless the base tables are bootstrapped first:

1. Start local Supabase (`supabase start` — uses `supabase/config.toml` with PostgreSQL 17 and `auth.users`).
2. Apply [`supabase/development_full_schema.sql`](../../supabase/development_full_schema.sql) to initialize all base and reconciled tables, indexes, functions, triggers, and RLS policies.
3. Optionally validate migration compatibility by applying `supabase/migrations/*.sql` sequentially and running `supabase/seed.sql`.

### Static Migration Guardrails (`scripts/check-migrations.mjs`)
CI runs `node scripts/check-migrations.mjs` (also exposed at root via `npm run check:migrations`). It validates without executing SQL:
- Filename format `YYYYMMDDHHMMSS_snake_case.sql`
- Strictly unique timestamps across `supabase/migrations/`
- Non-empty executable SQL (after stripping `--` and `/* ... */` comments)
- Rejects destructive DDL outside comments:
  - `DROP DATABASE`
  - `DROP SCHEMA ... CASCADE`
  - `DROP TABLE`
  - `TRUNCATE`
  - Unguarded `ALTER TABLE ... DROP COLUMN` (missing `IF EXISTS`)

### Production Workflow (`brjltpxgthgjiaufycvc`)
1. Always create a verified backup / confirm Point-in-Time Recovery (PITR) before applying schema changes.
2. Rehearse pending migrations against an isolated staging Supabase project first.
3. Apply migrations manually via `supabase db push` or reviewed SQL Editor execution in timestamp order (`db push` does **not** run `supabase/seed.sql`).
4. Regenerate TypeScript types via `supabase gen types typescript` into `shared/types/` after schema updates.

---

## 4. Production `schema_migrations` Reconciliation (`brjltpxgthgjiaufycvc`)

Read-only inspection of production `brjltpxgthgjiaufycvc` established that `supabase_migrations.schema_migrations` currently contains **7 historical entries** applied directly from Dashboard/MCP timestamps:

| Recorded Live Version | Corresponding Repo Migration / State |
| --- | --- |
| `20261001063232` | `20261001000001_core_schema.sql` |
| `20261001063304` | `20261001000002_analytics_tables.sql` |
| `20261001063334` | `20261001000003_indexes.sql` |
| `20261001063419` | `20261001000004_analytics_functions.sql` |
| `20261001063700` | `20261001000005_rls_security.sql` |
| `20261010190100` | Equivalent to `20261008000001_fix_security_and_performance_linter.sql` |
| `20261011182612` | `refresh_seed_analytics_timestamps` (Dashboard one-off seed refresh) |

Pending repo migrations **`20261020000001` through `20261210000001`** are **not yet recorded or applied** in `brjltpxgthgjiaufycvc`.

### Reviewed Maintenance Window Steps (Staging First)
1. Link CLI to the target project (`supabase link --project-ref <ref>`) and inspect drift with `supabase migration list` (read-only).
2. Mark the 6 already-applied repo equivalents as applied in `schema_migrations` so `supabase db push` does not attempt to re-apply them, and revert/clean any mismatched remote-only placeholders if needed:
   ```bash
   supabase migration repair --status applied 20261001000001 20261001000002 20261001000003 20261001000004 20261001000005 20261008000001
   ```
   *(Verify whether `20261001063232`..`20261011182612` should be marked `--status reverted` in `schema_migrations` after recording the canonical IDs, per `supabase migration list` output.)*
3. **Important pre-check for `20261124000001_update_subscription_plans.sql`:** Live `public.plans` uses `monthly_events`/`max_projects`/`allowed_origins`, not `price`/`interval`/`visitor_limit`/`project_limit`/`allowed_origins_limit`. Either verify compatibility or mark `20261124000001` applied/skipped via `supabase migration repair --status applied 20261124000001` because `20261128000001`, `20261129000001`, `20261130000001`, and `20261210000001` supersede it using the live `public.plans` column names.
4. Preview pending SQL with `supabase db push --dry-run` before executing `supabase db push` for `20261020000001` and `20261128000001`–`20261210000001`.
5. Post-push verification: confirm `projects.is_pinned` is `NOT NULL DEFAULT false`, `plans` contains all 5 canonical tiers, and `backend` health/smoke checks pass.
