# WebPulse Analytics — Row Level Security (RLS) & Access Policies

## 1. Runtime Database Access Model

- **Server-Only Database Client:** Only `@webpulse/server` instantiates `@supabase/supabase-js` (`packages/server/src/config/supabase.js`), using `SUPABASE_SERVICE_KEY` (`service_role`).
- **Service Role Bypass:** Because `service_role` bypasses PostgreSQL RLS, application-level authorization is enforced in `@webpulse/server` middleware (`auth.js`, `entitlements.js`) and helpers (`utils/projectAuth.js`).
- **Frontend Apps (`web-v1`, `web-v2`, `marketing`):** All three SPAs send credentialed requests exclusively to the Express API (`utils/api.js`) via HttpOnly session cookies. None instantiate a Supabase client or execute direct PostgREST queries. (`packages/web-v2/src/lib/supabase/alerts.js` and `apiKeys.js` are client-side `localStorage` stubs.)
- **Custom JWTs vs `auth.uid()`:** Authentication issues custom Express JWTs backed by `public.users` and `public.user_sessions`, not Supabase Auth (`auth.users`). Therefore `auth.uid()` is `NULL` for backend users, and RLS policies serve as defense-in-depth / PostgREST exposure protection against direct `anon` or misconfigured client access.

---

## 2. Storage Policies

- **Buckets:** `0` (`storage.buckets` is empty on live `brjltpxgthgjiaufycvc`).
- **Storage RLS Policies:** None. Avatar images are stored on Cloudinary (`packages/server/src/controllers/user.controller.js`).

---

## 3. Table RLS & Policy Matrix

All 30 tables in `public` have `ENABLE ROW LEVEL SECURITY`. Policies use InitPlan optimization `(SELECT auth.uid())` and `public.has_project_access(project_id)` (`STABLE`, `SECURITY INVOKER`, `SET search_path = ''`).

| Table | RLS Enabled | Roles & Operations | Policy Summary |
| --- | --- | --- | --- |
| `public.users` | Yes | `authenticated` `ALL` | `id = (SELECT auth.uid())` |
| `public.profiles` | Yes | `authenticated` `ALL` | `id = (SELECT auth.uid())` |
| `public.user_sessions` | Yes | `authenticated` `SELECT`, `UPDATE` | `user_id = (SELECT auth.uid())` (server inserts via service role) |
| `public.plans` | Yes | `public` `SELECT` | `USING (true)` (public pricing read; writes service-role only) |
| `public.projects` | Yes | `authenticated` `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT`: owner (`owner_id`/`user_id`) or `project_members`; `INSERT`/`UPDATE`/`DELETE`: owner (`owner_id`/`user_id`) only |
| `public.project_members` | Yes | `authenticated` `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT`: `has_project_access(project_id)`; writes: project owner only |
| `public.project_invitations` | Yes | `authenticated` `SELECT`, `ALL` | `SELECT`: project owner or `lower(invited_email) = lower(auth.jwt()->>'email')`; `ALL`: project owner |
| `public.project_origins` | Yes | `authenticated` `SELECT`, `ALL` | `SELECT`: `has_project_access(project_id)`; `ALL`: project owner |
| `public.project_settings` | Yes | `authenticated` `SELECT`, `UPDATE` | `has_project_access(project_id)` |
| `public.visitors` | Yes | `authenticated` `SELECT` | `has_project_access(project_id)` (ingestion via service role) |
| `public.sessions` | Yes | `authenticated` `SELECT` | `has_project_access(project_id)` |
| `public.page_views` | Yes | `authenticated` `SELECT` | `has_project_access(project_id)` |
| `public.events` | Yes | `authenticated` `SELECT` | `has_project_access(project_id)` |
| `public.analytics_daily` | Yes | `authenticated` `SELECT` | `has_project_access(project_id)` |
| `public.ingested_events` | Yes | *None (0 client policies)* | Service role only (`consume_monthly_event_quota`) |
| `public.counters` | Yes | `authenticated` `SELECT` | `has_project_access(project_id)` |
| `public.usages` | Yes | `authenticated` `SELECT` | `has_project_access(project_id)` |
| `public.payments` | Yes | *None in repo (live: `"Service role full access"`)* | Service role only |
| `public.api_keys` | Yes | `authenticated` `ALL` | `has_project_access(project_id)` |
| `public.alerts` | Yes | `authenticated` `ALL` | `has_project_access(project_id)` |
| `public.alert_events` | Yes | `authenticated` `SELECT` | `EXISTS (SELECT 1 FROM alerts a WHERE a.id = alert_id AND has_project_access(a.project_id))` |
| `public.shared_reports` | Yes | `authenticated` `SELECT`, `ALL` | `SELECT`: `has_project_access(project_id)`; `ALL`: `user_id = (SELECT auth.uid())` |
| `public.alpha_feature_usage` | Yes | `authenticated` `SELECT` | `user_id = (SELECT auth.uid())` |
| `public.webhooks` | Yes | `authenticated` `SELECT`, `ALL` | `SELECT`: `has_project_access(project_id)`; `ALL`: project owner |
| `public.webhook_deliveries` | Yes | `authenticated` `SELECT` | `has_project_access(project_id)` |
| `public.scheduled_reports` | Yes | `authenticated` `ALL` | `user_id = (SELECT auth.uid())` |
| `public.custom_dashboards` | Yes | `authenticated` `ALL` | `user_id = (SELECT auth.uid())` |
| `public.activity_logs` | Yes | `authenticated` `SELECT`, `INSERT` | `has_project_access(project_id)` |
| `public.audit_logs` | Yes | `authenticated` `SELECT` | `user_id = (SELECT auth.uid())`; `REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated, anon` (duplicate `"Users can view own audit logs"` cleaned up in `20261210000001`) |
| `public.notifications` | Yes | `authenticated` `ALL` | `user_id = (SELECT auth.uid())` |

---

## 4. Hardening Considerations Before Any Future Direct Client Queries

If direct frontend Supabase queries (`anon` key + Supabase Auth JWT) are ever introduced, address the following beforehand:
1. **Sensitive columns on `public.users`:** `password_hash`, `otp_code`, `reset_token`, `linked_accounts.telegram.bot_token`, and `telegram_bot_token` are currently inside `public.users`, where `"Users can view and edit their own user record"` allows `SELECT *` for `auth.uid() = id`. Use column-level privileges or move secrets out before exposing PostgREST directly.
2. **Role-narrow `api_keys` and `project_settings`:** Migration `20261008000001` grants `FOR ALL` on `api_keys` and `UPDATE` on `project_settings` to all `has_project_access(project_id)` members (including `viewer`/`analyst`). Restrict mutations to `'owner'`/`'admin'` if direct client access is enabled.
3. **Avoid multiple permissive `SELECT` policies:** Keep `FOR INSERT/UPDATE/DELETE` policies separate from `FOR SELECT` on tables where members have `SELECT` and owners have mutations (`project_origins`, `project_invitations`, `shared_reports`, `webhooks`) to avoid Supabase Database Linter warnings.
