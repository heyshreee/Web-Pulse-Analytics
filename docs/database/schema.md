# WebPulse Analytics — Database Schema Reference

**Database Engine:** PostgreSQL 17 (Supabase `17.6.1.063`, project `brjltpxgthgjiaufycvc`)  
**Source of Truth:** [`supabase/migrations/`](../../supabase/migrations/) (13 forward-only SQL migrations) and [`supabase/development_full_schema.sql`](../../supabase/development_full_schema.sql) (fresh local PostgreSQL 17 bootstrap).

---

## 1. Architecture, Extensions & Roles

### Identity & Access Model
- **Custom Server-Side Identity (`public.users` + `public.user_sessions`):** `@webpulse/server` authenticates users with bcrypt/Google OAuth against `public.users` and issues revocable HttpOnly JWT sessions recorded in `public.user_sessions` (keyed on JWT `jti`).
- **Supabase Auth Bridge (`public.profiles`):** `public.profiles` (`id -> auth.users(id)`) is provisioned in migration `20261001000001` for optional Supabase Auth compatibility, but is not queried by the Express server or frontends.
- **No Direct Frontend DB Access:** `packages/web-v1`, `packages/web-v2`, and `packages/marketing` communicate exclusively with `@webpulse/server` via REST + Socket.IO. `@webpulse/server` connects to Supabase with `SUPABASE_SERVICE_KEY` (`service_role`).
- **No Supabase Storage Buckets:** `storage.buckets` is empty (`0` buckets, `0` storage policies). User avatars are uploaded to Cloudinary.

### Extensions
| Extension | Schema | Purpose |
| --- | --- | --- |
| `pgcrypto` | `extensions` | `gen_random_bytes()` for verification tokens (used in `20261128000001`) |
| `uuid-ossp` | `extensions` | UUID compatibility helpers |
| `pg_cron` | `pg_catalog` | Scheduled job support (live Supabase) |
| `pg_stat_statements` | `extensions` | Query performance diagnostics (live Supabase) |
| `supabase_vault` | `vault` | Encrypted secrets storage (live Supabase) |

### Postgres / Supabase Roles
| Role | Privileges & Usage |
| --- | --- |
| `service_role` | Used exclusively by `@webpulse/server`; bypasses Row Level Security (RLS) for auth, ingestion, billing, and retention cleanup. |
| `authenticated` | Covered by RLS policies on user/project tables; granted `SELECT` only on `public.audit_logs` (`UPDATE`, `DELETE` explicitly revoked). |
| `anon` | Read-only access to `public.plans` via `"Allow public read access for plans"`; `UPDATE`, `DELETE` revoked on `public.audit_logs`. |

---

## 2. Tables & Columns Inventory

### 2.1 Identity, Sessions & Subscription Plans

#### `public.users`
Application user accounts (pre-existing base table, extended in `20261130000001`, `20261130000002`, and `20261210000001`).

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Account UUID |
| `email` | `text` | `UNIQUE NOT NULL` | Login email |
| `password_hash` | `text` | nullable | Bcrypt hash (or `'google_auth'` placeholder) |
| `name` | `text` | nullable | Display name |
| `role` | `text` | `NOT NULL DEFAULT 'user'` | Account role |
| `is_verified` | `boolean` | `NOT NULL DEFAULT false` | Email OTP / OAuth verification flag |
| `plan` | `text` | `NOT NULL DEFAULT 'nano'`, `CHECK users_plan_check` | `'free','basic','nano','lite','pro','business','max','enterprise'` |
| `plan_id` | `text` | nullable | Legacy plan identifier |
| `otp_code` | `text` | nullable | 6-digit email verification OTP |
| `otp_expires_at` | `timestamptz` | nullable | OTP expiration |
| `reset_token` | `text` | nullable | Legacy reset token column (active resets use `user_sessions`) |
| `reset_token_expires_at` | `timestamptz` | nullable | Legacy reset expiry |
| `google_id` | `text` | nullable | Google OAuth `sub` claim |
| `avatar_url` | `text` | nullable | Cloudinary / Google avatar URL |
| `bio` | `text` | nullable | Profile bio (`20261210000001`) |
| `timezone` | `text` | `DEFAULT 'UTC'` | User timezone (`20261210000001`) |
| `language` | `text` | `DEFAULT 'en-US'` | UI language preference (`20261210000001`) |
| `job_title` | `text` | nullable | User job title (`20261210000001`) |
| `notification_preferences` | `jsonb` | `DEFAULT '{"email":true,...}'::jsonb` | Per-channel notification flags (`20261210000001`) |
| `linked_accounts` | `jsonb` | `DEFAULT '{}'::jsonb` | Server-side Telegram integration metadata & bot token (`20261210000001`) |
| `storage_used` | `bigint` | `DEFAULT 0` | Cached metadata footprint in bytes (`20261210000001`) |
| `storage_limit` | `bigint` | `DEFAULT 1073741824` | Cached plan storage ceiling in bytes (`20261210000001`) |
| `razorpay_customer_id` | `text` | nullable | Razorpay customer reference |
| `razorpay_subscription_id` | `text` | nullable | Razorpay subscription reference |
| `telegram_chat_id` | `text` | nullable | Legacy Telegram chat ID |
| `telegram_bot_token` | `text` | nullable | Legacy Telegram bot token |
| `telegram_notifications_enabled` | `boolean` | `NOT NULL DEFAULT false` | Legacy Telegram flag |
| `alpha_revoked` | `boolean` | `NOT NULL DEFAULT false` | Revokes Alpha surface access (`20261130000001`) |
| `alpha_flags` | `jsonb` | `NOT NULL DEFAULT '{}'::jsonb` | Experimental feature flags (`20261130000001`) |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Auto-updated via trigger |

#### `public.profiles`
Created in `20261001000001` for optional Supabase Auth compatibility.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` |
| `full_name` | `text` | nullable |
| `email` | `text` | nullable |
| `avatar_url` | `text` | nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### `public.user_sessions`
Created in `20261020000001` for server-side revocable JWT sessions (`jti`) and single-use password reset tokens.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | `NOT NULL` |
| `token_id` | `text` | `NOT NULL UNIQUE` |
| `purpose` | `text` | `NOT NULL DEFAULT 'session'` (`'session'` or `'password_reset'`) |
| `user_agent` | `text` | nullable |
| `ip` | `text` | nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `last_seen_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `expires_at` | `timestamptz` | `NOT NULL` |
| `revoked_at` | `timestamptz` | nullable |

#### `public.plans`
Pre-existing subscription tier table extended in `20261128000001`, updated in `20261129000001`, `20261130000001`, and `20261210000001`. Canonical 5 tiers (`nano`, `lite`, `pro`, `max`, `enterprise`) align with `packages/server/src/config/plans.js`.

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `text` | `PRIMARY KEY` | `'nano'`, `'lite'`, `'pro'`, `'max'`, `'enterprise'` |
| `name` | `text` | `NOT NULL` | Display name |
| `price_inr` | `numeric` | `NOT NULL DEFAULT 0` | Monthly INR price |
| `price_usd` | `numeric(10,2)` | `NOT NULL DEFAULT 0` | Monthly USD price |
| `monthly_events` | `bigint` | `NOT NULL DEFAULT 10000` | Monthly event quota |
| `max_projects` | `integer` | `NOT NULL DEFAULT 1` | Max projects per account |
| `storage_limit` | `bigint` | `NOT NULL DEFAULT 1073741824` | Storage limit (bytes) |
| `retention_days` | `integer` | `NOT NULL DEFAULT 7` | Raw telemetry retention window |
| `allowed_origins` | `integer` | `NOT NULL DEFAULT 3` | Verified origins per project |
| `refresh_rate` | `integer` | `NOT NULL DEFAULT 60` | Dashboard refresh cadence (seconds) |
| `live_logs` | `boolean` | `NOT NULL DEFAULT false` | Live visitor log access |
| `email_integrity` | `boolean` | `NOT NULL DEFAULT false` | Email integrity feature flag |
| `share_report` | `integer` | `NOT NULL DEFAULT 1` | Shared report quota |
| `team_members_limit` | `integer` | `NOT NULL DEFAULT 1` | Seats per project |
| `share_reports_limit` | `integer` | `NOT NULL DEFAULT 1` | Monthly shared reports cap |
| `share_link_expiry_days` | `integer` | `NOT NULL DEFAULT 7` | Snapshot link TTL |
| `api_requests_per_minute` | `integer` | `NOT NULL DEFAULT 30` | Authenticated API rate limit |
| `ingestion_events_per_second` | `integer` | `NOT NULL DEFAULT 10` | Per-project ingestion sustained rate |
| `ingestion_burst` | `integer` | `NOT NULL DEFAULT 20` | Per-project ingestion burst |
| `description` | `text` | nullable | Plan description |
| `features` | `jsonb` | `NOT NULL DEFAULT '[]'::jsonb` | Display feature bullet list |
| `limits` | `jsonb` | `NOT NULL DEFAULT '{}'::jsonb` | Canonical JSON limit object |
| `entitlements` | `jsonb` | `NOT NULL DEFAULT '{}'::jsonb` | Feature flags map |
| `access` | `jsonb` | `NOT NULL DEFAULT '{}'::jsonb` | Surface flags (`marketing`, `v1`, `v2_beta`, `alpha`) |
| `price`, `interval`, `visitor_limit`, `project_limit`, `allowed_origins_limit` | legacy | defaulted in `development_full_schema.sql` | Compatibility columns for `20261124000001` on fresh local setups |
| `created_at` / `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Timestamps |

---

### 2.2 Projects, Access Control & Origins

#### `public.projects`
Pre-existing table extended in `20261001000001`, `20261129000001`, and `20261210000001`.

| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Project UUID |
| `name` | `text` | `NOT NULL` | Project name |
| `user_id` | `uuid` | nullable | Legacy/primary owner user ID |
| `owner_id` | `uuid` | nullable | Backfilled from `user_id` (`20261001000001`) |
| `slug` | `text` | nullable | URL slug |
| `domain` | `text` | nullable | Primary domain |
| `tracking_id` | `text` | `UNIQUE NOT NULL` | Public `trk_...` token |
| `target_url` | `text` | nullable | Tracked website URL |
| `allowed_origins` | `text` | nullable | Legacy/synced comma-separated verified origins |
| `environment` | `text` | `NOT NULL DEFAULT 'production'` | Environment label |
| `description` | `text` | nullable | Optional project description |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` | Active vs paused/archived |
| `tracking_enabled` | `boolean` | `NOT NULL DEFAULT true` | Tracking toggle |
| `is_pinned` | `boolean` | `NOT NULL DEFAULT false` | Sidebar pinning flag (existed live as nullable; reconciled `NOT NULL DEFAULT false` in `20261210000001`) |
| `timezone` | `text` | `DEFAULT 'UTC'` | Project reporting timezone (`20261210000001`) |
| `notifications` | `jsonb` | `DEFAULT '{"trafficSpikes":true,"weeklyDigest":false}'::jsonb` | Per-project alert preferences (`20261210000001`) |
| `plan` | `text` | nullable | Optional project-level plan override (`20261210000001`) |
| `share_token` | `text` | nullable | Legacy share token |
| `is_public_shared` | `boolean` | `NOT NULL DEFAULT false` | Legacy share flag |
| `archived_at` | `timestamptz` | nullable | Archive timestamp (`20261129000001`) |
| `created_at` / `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | `updated_at` auto-updated via trigger |

**Project Pinning (`is_pinned`) Verification:**
- Live `brjltpxgthgjiaufycvc` already contained nullable `public.projects.is_pinned boolean DEFAULT false`.
- Migration `20261210000001` formalizes `is_pinned boolean NOT NULL DEFAULT false` (backfilling `NULL -> false`) and adds `idx_projects_user_pinned (user_id, is_pinned, created_at DESC)`.
- `@webpulse/server` exposes `PUT /api/v1/projects/:id/pin` (`projectController.togglePin`).
- `packages/web-v1` reads `p.is_pinned` in `Layout.jsx` for the "Pinned domains" sidebar list; neither `web-v1` nor `web-v2` currently exposes a pin toggle button.

#### `public.project_members`
Created in `20261001000001`, extended in `20261128000001` (`status`) and `20261130000001` (`analyst` role).

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `project_id` | `uuid` | `NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE` |
| `user_id` | `uuid` | `NOT NULL` |
| `role` | `text` | `NOT NULL DEFAULT 'viewer' CHECK (role IN ('owner','admin','editor','analyst','viewer'))` |
| `status` | `text` | `NOT NULL DEFAULT 'active'` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| *Unique* | — | `UNIQUE(project_id, user_id)` |

#### `public.project_invitations`
Created in `20261129000001`, role check updated in `20261130000001`.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `project_id` | `uuid` | `NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE` |
| `invited_by` | `uuid` | `NOT NULL REFERENCES public.users(id) ON DELETE CASCADE` |
| `invited_email` | `text` | `NOT NULL` |
| `role` | `text` | `NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin','analyst','viewer'))` |
| `token_hash` | `text` | `NOT NULL UNIQUE` |
| `status` | `text` | `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','revoked','expired'))` |
| `expires_at` | `timestamptz` | `NOT NULL DEFAULT (now() + interval '7 days')` |
| `responded_at` | `timestamptz` | nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### `public.project_origins`
Created in `20261128000001` (exact-origin allowlist & ownership verification).

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `project_id` | `uuid` | `NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE` |
| `origin` | `text` | `NOT NULL` |
| `hostname` | `text` | `NOT NULL` |
| `status` | `text` | `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','blocked'))` |
| `verification_method` | `text` | `CHECK (verification_method IN ('dns_txt','file','legacy_migration'))` |
| `verification_token` | `text` | `NOT NULL` |
| `verified_at` / `blocked_at` / `last_checked_at` | `timestamptz` | nullable |
| `created_at` / `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| *Unique* | — | `UNIQUE(project_id, origin)` |

#### `public.project_settings`
Created in `20261001000001`.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `project_id` | `uuid` | `PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE` |
| `tracking_enabled` | `boolean` | `NOT NULL DEFAULT true` |
| `anonymize_ip` | `boolean` | `NOT NULL DEFAULT true` |
| `respect_dnt` | `boolean` | `NOT NULL DEFAULT true` |
| `session_timeout_minutes` | `integer` | `NOT NULL DEFAULT 30` |
| `retention_days` | `integer` | `NOT NULL DEFAULT 365` |
| `created_at` / `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

---

### 2.3 Analytics Telemetry & Aggregation

#### `public.visitors`
Pre-existing table extended in `20261001000001` and `20261210000001`.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | nullable (`20261210000001`) |
| `project_id` | `uuid` | `REFERENCES public.projects(id) ON DELETE CASCADE` |
| `session_id` | `text` | Unique via `visitors_session_id_key` (`onConflict: 'session_id'`) |
| `visitor_hash` | `text` | nullable |
| `ip_address`, `user_agent`, `page_url`, `referrer` | `text` | nullable |
| `device_type`, `browser`, `browser_version`, `os`, `operating_system`, `operating_system_version`, `language` | `text` | nullable |
| `country`, `country_code`, `country_name`, `city`, `region` | `text` | nullable |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` |
| `first_seen_at`, `last_seen_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `last_seen` | `timestamptz` | `DEFAULT now()` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### `public.sessions`
Created in `20261001000002`.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `project_id` | `uuid` | `NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE` |
| `visitor_id` | `uuid` | `REFERENCES public.visitors(id) ON DELETE CASCADE` |
| `session_id` | `text` | `NOT NULL` (`UNIQUE(project_id, session_id)`) |
| `started_at`, `last_activity_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `ended_at` | `timestamptz` | nullable |
| `duration_seconds` | `integer` | `DEFAULT 0` |
| `page_views` | `integer` | `NOT NULL DEFAULT 1` |
| `event_count` | `integer` | `NOT NULL DEFAULT 0` |
| `entry_page`, `exit_page`, `referrer` | `text` | nullable |
| `utm_source`, `utm_medium`, `utm_campaign` | `text` | nullable |
| `device_type`, `browser`, `operating_system`, `country_code` | `text` | nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### `public.page_views`
Pre-existing table extended in `20261001000002` and `20261210000001`.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | nullable (`20261210000001`) |
| `project_id` | `uuid` | `NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE` |
| `visitor_id` | `uuid` | `REFERENCES public.visitors(id) ON DELETE SET NULL` |
| `session_id` | `uuid` | `REFERENCES public.sessions(id) ON DELETE SET NULL` |
| `page_url`, `path`, `url`, `title`, `referrer` | `text` | nullable |
| `viewed_at`, `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### `public.events`
Created in `20261001000002`.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `bigint` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` |
| `project_id` | `uuid` | `NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE` |
| `visitor_id` | `uuid` | `REFERENCES public.visitors(id) ON DELETE SET NULL` |
| `session_id` | `uuid` | `REFERENCES public.sessions(id) ON DELETE SET NULL` |
| `event_name` | `text` | `NOT NULL` |
| `event_category`, `page_path` | `text` | nullable |
| `properties` | `jsonb` | `DEFAULT '{}'::jsonb` |
| `occurred_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### `public.analytics_daily`
Created in `20261001000002`.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `bigint` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` |
| `project_id` | `uuid` | `NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE` |
| `date` | `date` | `NOT NULL` (`UNIQUE(project_id, date)`) |
| `visitors`, `sessions`, `page_views`, `events` | `bigint` | `NOT NULL DEFAULT 0` |

#### `public.ingested_events`
Created in `20261128000001` for `event_id` deduplication.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `bigint` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` |
| `project_id` | `uuid` | `NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE` |
| `event_id` | `text` | `NOT NULL` (`UNIQUE(project_id, event_id)`) |
| `month` | `text` | `NOT NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

---

### 2.4 Quotas, Billing, Keys, Webhooks, Reporting & Logs

| Table | PK | Foreign Keys | Key Columns & Constraints |
| --- | --- | --- | --- |
| `public.counters` | `id uuid` | `project_id -> projects(id) CASCADE` | `key text DEFAULT 'visits'`, `count bigint DEFAULT 0`, `UNIQUE(project_id, key)` |
| `public.usages` | `id uuid` | `user_id -> users(id) CASCADE`, `project_id -> projects(id) CASCADE` | `month text`, `views bigint DEFAULT 0`, `shared_reports_created int DEFAULT 0`, `alerts_sent jsonb DEFAULT '{}'`, legacy `event_type`/`count`/`period`; unique index on `(project_id, month)` |
| `public.payments` | `id uuid` | `user_id -> users(id) SET NULL` | `amount numeric NOT NULL`, `currency DEFAULT 'USD'`, `status DEFAULT 'paid'`, `method DEFAULT 'razorpay'`, `plan_id`, `provider_payment_id`, `provider_order_id`, `metadata jsonb` |
| `public.api_keys` | `id uuid` | `project_id -> projects(id) CASCADE` | `name NOT NULL`, `key_prefix NOT NULL`, `key_hash NOT NULL`, `last_used_at`, `expires_at`, `revoked_at` |
| `public.shared_reports` | `id uuid` | `project_id -> projects(id) CASCADE`, `user_id -> users(id) CASCADE` | `month NOT NULL`, `token_hash text UNIQUE NOT NULL`, `report_title`, `range_key DEFAULT '7d'`, `snapshot_data jsonb`, `expires_at NOT NULL`, `revoked_at` |
| `public.alerts` | `id uuid` | `project_id -> projects(id) CASCADE` | `name`, `metric`, `condition`, `threshold numeric`, `enabled bool DEFAULT true`, `last_triggered_at` *(unused at runtime today)* |
| `public.alert_events` | `id bigint IDENTITY` | `alert_id -> alerts(id) CASCADE` | `triggered_at`, `metric_value numeric`, `message` *(unused at runtime today)* |
| `public.webhooks` | `id uuid` | `project_id -> projects(id) CASCADE`, `user_id -> users(id) CASCADE` | `url NOT NULL`, `events text[]`, `secret_hash`, `secret_prefix`, `is_active DEFAULT true`, `last_triggered_at` |
| `public.webhook_deliveries` | `id uuid` | `webhook_id -> webhooks(id) CASCADE`, `project_id -> projects(id) CASCADE` | `event_type`, `status CHECK ('pending','success','failed')`, `attempt_count`, `http_status`, `error_message`, `next_retry_at` |
| `public.scheduled_reports` | `id uuid` | `project_id -> projects(id) CASCADE`, `user_id -> users(id) CASCADE` | `recipient_email`, `cadence CHECK ('daily','weekly','monthly')`, `format CHECK ('csv','pdf')`, `is_active`, `last_sent_at`, `last_status` *(unused at runtime today)* |
| `public.custom_dashboards` | `id uuid` | `project_id -> projects(id) CASCADE` (nullable), `user_id -> users(id) CASCADE` | `name`, `layout jsonb`, `is_org_wide boolean DEFAULT false` *(unused at runtime today)* |
| `public.alpha_feature_usage` | `id uuid` | `user_id -> users(id) CASCADE` | `feature_key text NOT NULL`, `metadata jsonb NOT NULL DEFAULT '{}'` |
| `public.activity_logs` | `id uuid` | `user_id -> users(id) SET NULL`, `project_id -> projects(id) CASCADE` | `action NOT NULL`, `details`, `status DEFAULT 'success'`, `ip_address`, `session_id`, `resource`, `user_agent`, `entity_type`, `entity_id`, `metadata jsonb` |
| `public.audit_logs` | `id uuid` | `user_id -> users(id) SET NULL` | `action NOT NULL`, `target`, `metadata jsonb`, `details jsonb`, `ip_address`, `created_at` (append-only for `authenticated`/`anon`) |
| `public.notifications` | `id uuid` | `user_id uuid NOT NULL` | `title`, `message`, `type DEFAULT 'info'`, `is_read boolean DEFAULT false`, `action_url` |

---

## 3. Indexes Catalog

| Table | Index Name | Definition / Columns | Migration |
| --- | --- | --- | --- |
| `projects` | `projects_user_archived_idx` | `(user_id, archived_at)` | `20261129000001` |
| `projects` | `idx_projects_user_pinned` | `(user_id, is_pinned, created_at DESC)` | `20261210000001` |
| `project_origins` | `idx_project_origins_project_status` | `(project_id, status)` | `20261128000001` |
| `project_invitations` | `project_invitations_project_status_idx` | `(project_id, status)` | `20261129000001` |
| `project_invitations` | `project_invitations_email_status_idx` | `(lower(invited_email), status)` | `20261129000001` |
| `user_sessions` | `idx_user_sessions_token_id` | `(token_id)` | `20261020000001` |
| `user_sessions` | `idx_user_sessions_user_id` | `(user_id, purpose)` | `20261020000001` |
| `page_views` | `page_views_project_time_idx` | `(project_id, viewed_at DESC)` | `20261001000003` |
| `page_views` | `page_views_project_path_idx` | `(project_id, path)` | `20261001000003` |
| `page_views` | `page_views_session_idx` | `(session_id)` | `20261001000003` |
| `page_views` | `page_views_visitor_id_idx` | `(visitor_id)` | `20261008000001` |
| `page_views` | `page_views_project_path_time_idx` | `(project_id, path, created_at DESC)` | `20261129000001` |
| `page_views` | `page_views_user_id_idx` | `(user_id)` | `20261210000001` |
| `events` | `events_project_time_idx` | `(project_id, occurred_at DESC)` | `20261001000003` |
| `events` | `events_project_name_idx` | `(project_id, event_name)` | `20261001000003` |
| `events` | `events_properties_idx` | `USING gin (properties)` | `20261001000003` |
| `events` | `events_session_id_idx` | `(session_id)` | `20261008000001` |
| `events` | `events_visitor_id_idx` | `(visitor_id)` | `20261008000001` |
| `sessions` | `sessions_project_last_activity_idx` | `(project_id, last_activity_at DESC)` | `20261001000003` |
| `sessions` | `sessions_project_started_idx` | `(project_id, started_at DESC)` | `20261001000003` |
| `sessions` | `sessions_visitor_idx` | `(visitor_id)` | `20261001000003` |
| `sessions` | `sessions_project_utm_idx` | `(project_id, utm_source, utm_medium, utm_campaign)` | `20261129000001` |
| `visitors` | `visitors_project_last_seen_idx` | `(project_id, last_seen_at DESC)` | `20261001000003` |
| `visitors` | `visitors_project_hash_idx` | `(project_id, visitor_hash)` | `20261001000003` |
| `visitors` | `visitors_project_country_device_idx` | `(project_id, country, device_type, last_seen DESC)` | `20261129000001` |
| `visitors` | `visitors_project_browser_os_idx` | `(project_id, browser, os)` | `20261129000001` |
| `visitors` | `visitors_user_id_idx` | `(user_id)` | `20261210000001` |
| `visitors` | `visitors_session_id_key` | `UNIQUE (session_id)` | `20261210000001` |
| `api_keys` | `api_keys_project_idx` | `(project_id)` | `20261001000003` |
| `alerts` | `alerts_project_idx` | `(project_id)` | `20261001000003` |
| `alert_events` | `alert_events_alert_time_idx` | `(alert_id, triggered_at DESC)` | `20261001000003` |
| `counters` | `counters_project_id_idx` | `(project_id)` | `20261008000001` |
| `usages` | `usages_project_id_idx` | `(project_id)` | `20261008000001` |
| `usages` | `idx_usages_project_month_unique` | `UNIQUE (project_id, month) WHERE project_id IS NOT NULL AND month IS NOT NULL` | `20261128000001` |
| `activity_logs` | `activity_logs_user_id_idx` | `(user_id)` | `20261008000001` |
| `audit_logs` | `idx_audit_logs_user_action_time` | `(user_id, action, created_at DESC)` | `20261130000001` |
| `ingested_events` | `idx_ingested_events_created_at` | `(created_at)` | `20261128000001` |
| `shared_reports` | `idx_shared_reports_project_month`, `idx_shared_reports_user_month`, `idx_shared_reports_expires` | `(project_id, month)`, `(user_id, month)`, `(expires_at)` | `20261128000001` |
| `alpha_feature_usage` | `idx_alpha_feature_usage_user_time` | `(user_id, created_at DESC)` | `20261130000001` |
| `webhooks` | `idx_webhooks_project_active` | `(project_id, is_active)` | `20261130000001` |
| `webhook_deliveries` | `idx_webhook_deliveries_webhook_time` | `(webhook_id, created_at DESC)` | `20261130000001` |

---

## 4. Functions & Triggers

### Triggers
All `BEFORE UPDATE` triggers invoke `public.update_updated_at()` (`SET search_path = ''`, sets `NEW.updated_at = pg_catalog.now()`):
- `trigger_users_updated_at` on `public.users` (`development_full_schema.sql`)
- `trigger_profiles_updated_at` on `public.profiles` (`20261001000001`)
- `trigger_projects_updated_at` on `public.projects` (`20261001000001`)
- `trigger_project_settings_updated_at` on `public.project_settings` (`20261001000001`)
- `trigger_alerts_updated_at` on `public.alerts` (`20261001000002`)
- `trigger_project_origins_updated_at` on `public.project_origins` (`20261128000001`)
- `trigger_webhooks_updated_at` on `public.webhooks` (`20261210000001`)
- `trigger_custom_dashboards_updated_at` on `public.custom_dashboards` (`20261210000001`)

### RPC & Helper Functions (All `SECURITY INVOKER`, `SET search_path = ''`)
| Function | Signature / Return | Runtime Usage |
| --- | --- | --- |
| `has_project_access(p_id uuid)` | `RETURNS boolean` (`STABLE SQL`) | RLS helper across project-scoped tables |
| `increment_project_counter(p_id uuid)` | `RETURNS void` | Called by `visitor.controller.js` on event ingestion |
| `consume_monthly_event_quota(p_user_id uuid, p_project_id uuid, p_month text, p_limit bigint, p_event_id text DEFAULT NULL)` | `RETURNS jsonb` | Advisory-locked monthly quota + `ingested_events` deduplication (`usage.service.js`) |
| `check_shared_report_quota(p_user_id uuid, p_month text, p_limit integer)` | `RETURNS jsonb` | Advisory-locked monthly shared report quota check (`share.service.js`) |
| `cleanup_expired_analytics(p_now timestamptz DEFAULT pg_catalog.now())` | `RETURNS jsonb` | Plan-retention purge of raw analytics + expired shared reports (`retention.service.js`) |
| `get_dashboard_summary`, `get_dashboard_comparison`, `get_visitors_timeseries`, `get_live_visitors`, `get_traffic_sources`, `get_top_pages`, `get_geography`, `get_devices`, `get_browsers`, `get_operating_systems`, `get_event_summary` | `RETURNS jsonb` | Defined in `20261001000004` / `20261008000001`; currently unused by backend controllers |
