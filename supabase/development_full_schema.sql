-- ============================================================================
-- WebPulse Analytics — Consolidated Local / Fresh-DB Bootstrap Schema (PG 17)
-- ============================================================================
-- PURPOSE:
--   1. Bootstraps a brand-new local PostgreSQL 17 / Supabase instance with the
--      11 pre-existing base tables that were originally created in the Supabase
--      Dashboard prior to `20261001000001_core_schema.sql` (`users`, `plans`,
--      `projects`, `visitors`, `page_views`, `counters`, `usages`, `payments`,
--      `activity_logs`, `audit_logs`, `notifications`).
--   2. Reflects the full reconciled schema through `20261210000001` so running
--      either this file standalone OR this file followed by `supabase/migrations/*.sql`
--      succeeds cleanly without column, return-type, or constraint contradictions.
--
-- SAFETY:
--   * 100% IDEMPOTENT & NON-DESTRUCTIVE (`IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`,
--     `CREATE OR REPLACE FUNCTION`, `DROP POLICY IF EXISTS ... CREATE POLICY`).
--   * NEVER executes `DROP TABLE`, `DROP COLUMN`, `DROP DATABASE`, or `TRUNCATE`.
--   * For existing staging/production databases (`brjltpxgthgjiaufycvc`), apply
--     versioned files in `supabase/migrations/` rather than pasting this file.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Extensions
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    CREATE SCHEMA IF NOT EXISTS extensions;
EXCEPTION
    WHEN insufficient_privilege THEN NULL;
END $$;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- 1. Trigger Helper Functions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = pg_catalog.now();
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Base Identity, Access & Plan Tables
-- ----------------------------------------------------------------------------

-- 2.1 Users table (Express backend custom JWT authentication)
CREATE TABLE IF NOT EXISTS public.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text UNIQUE NOT NULL,
    password_hash text,
    name text,
    role text NOT NULL DEFAULT 'user',
    is_verified boolean NOT NULL DEFAULT false,
    plan text NOT NULL DEFAULT 'nano',
    plan_id text,
    otp_code text,
    otp_expires_at timestamptz,
    reset_token text,
    reset_token_expires_at timestamptz,
    google_id text,
    avatar_url text,
    bio text,
    timezone text DEFAULT 'UTC',
    language text DEFAULT 'en-US',
    job_title text,
    notification_preferences jsonb DEFAULT '{"email":true,"email_reports":true,"browser":true,"security":true,"marketing":false}'::jsonb,
    linked_accounts jsonb DEFAULT '{}'::jsonb,
    storage_used bigint DEFAULT 0,
    storage_limit bigint DEFAULT 1073741824,
    razorpay_customer_id text,
    razorpay_subscription_id text,
    telegram_chat_id text,
    telegram_bot_token text,
    telegram_notifications_enabled boolean NOT NULL DEFAULT false,
    alpha_revoked boolean NOT NULL DEFAULT false,
    alpha_flags jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS bio text,
  ADD COLUMN IF NOT EXISTS timezone text DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS language text DEFAULT 'en-US',
  ADD COLUMN IF NOT EXISTS job_title text,
  ADD COLUMN IF NOT EXISTS notification_preferences jsonb DEFAULT '{"email":true,"email_reports":true,"browser":true,"security":true,"marketing":false}'::jsonb,
  ADD COLUMN IF NOT EXISTS linked_accounts jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS storage_used bigint DEFAULT 0,
  ADD COLUMN IF NOT EXISTS storage_limit bigint DEFAULT 1073741824,
  ADD COLUMN IF NOT EXISTS alpha_revoked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS alpha_flags jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_plan_check;
ALTER TABLE public.users
  ADD CONSTRAINT users_plan_check
  CHECK (plan = ANY (ARRAY[
    'free'::text,
    'basic'::text,
    'nano'::text,
    'lite'::text,
    'pro'::text,
    'business'::text,
    'max'::text,
    'enterprise'::text
  ]));

DROP TRIGGER IF EXISTS trigger_users_updated_at ON public.users;
CREATE TRIGGER trigger_users_updated_at
BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 2.2 Profiles table (optional 1:1 with auth.users if Supabase Auth is used)
CREATE TABLE IF NOT EXISTS public.profiles (
    id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name text,
    email text,
    avatar_url text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trigger_profiles_updated_at ON public.profiles;
CREATE TRIGGER trigger_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 2.3 Subscription Plans table
--     Includes canonical live columns plus defaulted legacy columns so both
--     historical migration 20261124000001 and 20261128000001+ apply cleanly.
CREATE TABLE IF NOT EXISTS public.plans (
    id text PRIMARY KEY,
    name text NOT NULL,
    price numeric NOT NULL DEFAULT 0,
    price_inr numeric NOT NULL DEFAULT 0,
    price_usd numeric(10,2) NOT NULL DEFAULT 0,
    interval text NOT NULL DEFAULT 'month',
    visitor_limit bigint NOT NULL DEFAULT 10000,
    project_limit integer NOT NULL DEFAULT 1,
    allowed_origins_limit integer NOT NULL DEFAULT 3,
    monthly_events bigint NOT NULL DEFAULT 10000,
    max_projects integer NOT NULL DEFAULT 1,
    storage_limit bigint NOT NULL DEFAULT 1073741824,
    retention_days integer NOT NULL DEFAULT 7,
    allowed_origins integer NOT NULL DEFAULT 3,
    refresh_rate integer NOT NULL DEFAULT 60,
    live_logs boolean NOT NULL DEFAULT false,
    email_integrity boolean NOT NULL DEFAULT false,
    share_report integer NOT NULL DEFAULT 1,
    team_members_limit integer NOT NULL DEFAULT 1,
    share_reports_limit integer NOT NULL DEFAULT 1,
    share_link_expiry_days integer NOT NULL DEFAULT 7,
    api_requests_per_minute integer NOT NULL DEFAULT 30,
    ingestion_events_per_second integer NOT NULL DEFAULT 10,
    ingestion_burst integer NOT NULL DEFAULT 20,
    description text,
    features jsonb NOT NULL DEFAULT '[]'::jsonb,
    limits jsonb NOT NULL DEFAULT '{}'::jsonb,
    entitlements jsonb NOT NULL DEFAULT '{}'::jsonb,
    access jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.plans
  ALTER COLUMN price_usd TYPE numeric(10,2) USING price_usd::numeric(10,2);

ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS price numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS interval text NOT NULL DEFAULT 'month',
  ADD COLUMN IF NOT EXISTS visitor_limit bigint NOT NULL DEFAULT 10000,
  ADD COLUMN IF NOT EXISTS project_limit integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS allowed_origins_limit integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS monthly_events bigint NOT NULL DEFAULT 10000,
  ADD COLUMN IF NOT EXISTS max_projects integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS storage_limit bigint NOT NULL DEFAULT 1073741824,
  ADD COLUMN IF NOT EXISTS retention_days integer NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS allowed_origins integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS refresh_rate integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS live_logs boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS email_integrity boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS share_report integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS team_members_limit integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS share_reports_limit integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS share_link_expiry_days integer NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS api_requests_per_minute integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS ingestion_events_per_second integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS ingestion_burst integer NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS entitlements jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS access jsonb NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO public.plans (
    id, name, price, price_inr, price_usd, interval, visitor_limit, project_limit, allowed_origins_limit,
    monthly_events, max_projects, storage_limit, retention_days, allowed_origins, refresh_rate,
    live_logs, email_integrity, share_report, team_members_limit, share_reports_limit, share_link_expiry_days,
    api_requests_per_minute, ingestion_events_per_second, ingestion_burst,
    description, features, limits, entitlements, access
) VALUES
(
  'nano', 'Nano', 0, 0, 0, 'month', 10000, 1, 3,
  10000, 1, 1073741824, 7, 3, 60,
  false, false, 1, 1, 1, 7, 30, 10, 20,
  'Entry-level privacy-first analytics for personal websites and testing.',
  '["1 Project", "Up to 3 Verified Origins", "10,000 events/mo", "7-day raw event retention", "60 sec refresh", "1 Shared report/mo (7d expiry)", "Basic API access"]'::jsonb,
  '{"monthly_events":10000,"projects":1,"origins_per_project":3,"team_members":1,"retention_days":7,"dashboard_refresh_seconds":60,"api_requests_per_minute":30,"ingestion_events_per_second":10,"ingestion_burst":20,"shared_reports_per_month":1,"share_link_expiry_days":7}'::jsonb,
  '{"basic_analytics":true,"visitor_analytics":true,"traffic_sources":true,"country_statistics":true,"device_analytics":true,"custom_events":true,"basic_rest_api":true,"domain_verification":true,"origin_protection":true,"security_notifications":true,"limited_report_sharing":true,"globe_analyze":false,"advanced_geo_analytics":false,"heatmaps":false,"real_time_analytics":false,"live_visitor_logs":false,"advanced_filters":false,"csv_export":false,"pdf_export":false,"scheduled_reports":false,"custom_dashboards":false,"team_collaboration":false,"webhooks":false,"v2_beta":false,"alpha_access":false,"email_integrity":false}'::jsonb,
  '{"marketing":true,"v1":true,"v2_beta":false,"alpha":false}'::jsonb
),
(
  'lite', 'Lite', 199, 199, 2.49, 'month', 100000, 3, 10,
  100000, 3, 5368709120, 30, 10, 30,
  false, false, 10, 3, 10, 30, 60, 30, 60,
  'Affordable analytics for individual developers and small websites.',
  '["3 Projects", "Up to 10 Verified Origins per project", "100,000 events/mo (shared)", "30-day data retention & 30s refresh", "Globe Analyze & Advanced Filters", "CSV & PDF analytics exports", "Up to 3 team members & 10 shared reports/mo"]'::jsonb,
  '{"monthly_events":100000,"projects":3,"origins_per_project":10,"team_members":3,"retention_days":30,"dashboard_refresh_seconds":30,"api_requests_per_minute":60,"ingestion_events_per_second":30,"ingestion_burst":60,"shared_reports_per_month":10,"share_link_expiry_days":30}'::jsonb,
  '{"basic_analytics":true,"visitor_analytics":true,"traffic_sources":true,"country_statistics":true,"device_analytics":true,"custom_events":true,"basic_rest_api":true,"domain_verification":true,"origin_protection":true,"security_notifications":true,"limited_report_sharing":true,"globe_analyze":true,"advanced_geo_analytics":true,"heatmaps":false,"real_time_analytics":false,"live_visitor_logs":false,"advanced_filters":true,"csv_export":true,"pdf_export":true,"scheduled_reports":false,"custom_dashboards":false,"team_collaboration":true,"webhooks":false,"v2_beta":false,"alpha_access":false,"email_integrity":false}'::jsonb,
  '{"marketing":true,"v1":true,"v2_beta":false,"alpha":false}'::jsonb
),
(
  'pro', 'Pro', 699, 699, 8.99, 'month', 1000000, 10, 10,
  1000000, 10, 21474836480, 90, 10, 5,
  true, true, 25, 3, 25, 90, 600, 100, 200,
  'Advanced analytics, API access, team collaboration, and V2 beta access.',
  '["10 Projects", "10 Verified Origins", "1,000,000 events/mo", "90-day data retention", "5 sec refresh", "3 Team members", "Live event logs", "Globe Analyze & full API", "CSV & PDF exports", "V2 Beta access"]'::jsonb,
  '{"monthly_events":1000000,"projects":10,"origins_per_project":10,"team_members":3,"retention_days":90,"dashboard_refresh_seconds":5,"api_requests_per_minute":600,"ingestion_events_per_second":100,"ingestion_burst":200,"shared_reports_per_month":25,"share_link_expiry_days":90}'::jsonb,
  '{"basic_analytics":true,"visitor_analytics":true,"traffic_sources":true,"country_statistics":true,"device_analytics":true,"custom_events":true,"basic_rest_api":true,"domain_verification":true,"origin_protection":true,"security_notifications":true,"limited_report_sharing":true,"globe_analyze":true,"advanced_geo_analytics":true,"heatmaps":true,"real_time_analytics":true,"live_visitor_logs":true,"advanced_filters":true,"csv_export":true,"pdf_export":true,"scheduled_reports":true,"custom_dashboards":false,"team_collaboration":true,"webhooks":true,"v2_beta":true,"alpha_access":false,"email_integrity":true}'::jsonb,
  '{"marketing":true,"v1":true,"v2_beta":true,"alpha":false}'::jsonb
),
(
  'max', 'Max', 1999, 1999, 24.99, 'month', 2000000, 25, 50,
  2000000, 25, 107374182400, 365, 50, 5,
  true, true, 500, 25, 500, 365, 300, 250, 500,
  'Full analytics capabilities, beta and invitation-only alpha access.',
  '["25 Projects", "50 Verified Origins per project", "2,000,000 events/mo (shared)", "Up to 365-day data retention", "5 sec refresh", "25 Team members (Owner/Admin/Analyst/Viewer)", "500 shared reports/mo (up to 365d expiry)", "Organization analytics, Audit logs & Webhooks", "V2 Beta & Alpha access"]'::jsonb,
  '{"monthly_events":2000000,"projects":25,"origins_per_project":50,"team_members":25,"retention_days":365,"dashboard_refresh_seconds":5,"api_requests_per_minute":300,"ingestion_events_per_second":250,"ingestion_burst":500,"shared_reports_per_month":500,"share_link_expiry_days":365}'::jsonb,
  '{"basic_analytics":true,"visitor_analytics":true,"traffic_sources":true,"country_statistics":true,"device_analytics":true,"custom_events":true,"basic_rest_api":true,"domain_verification":true,"origin_protection":true,"security_notifications":true,"limited_report_sharing":true,"globe_analyze":true,"advanced_geo_analytics":true,"heatmaps":true,"real_time_analytics":true,"live_visitor_logs":true,"advanced_filters":true,"csv_export":true,"pdf_export":true,"scheduled_reports":true,"custom_dashboards":true,"team_collaboration":true,"webhooks":true,"v2_beta":true,"alpha_access":true,"email_integrity":true}'::jsonb,
  '{"marketing":true,"v1":true,"v2_beta":true,"alpha":true}'::jsonb
),
(
  'enterprise', 'Enterprise', 0, 0, 0, 'month', 50000000, 500, 100,
  50000000, 500, 536870912000, 730, 100, 1,
  true, true, 500, 100, 500, 730, 6000, 1000, 2000,
  'For companies requiring custom capacity, security and support.',
  '["Negotiated event capacity", "Custom projects & domains", "Custom data retention", "Dedicated dashboard refresh", "Role-based access & SSO", "Priority support & SLA"]'::jsonb,
  '{"monthly_events":50000000,"projects":500,"origins_per_project":100,"team_members":100,"retention_days":730,"dashboard_refresh_seconds":1,"api_requests_per_minute":6000,"ingestion_events_per_second":1000,"ingestion_burst":2000,"shared_reports_per_month":500,"share_link_expiry_days":730}'::jsonb,
  '{"basic_analytics":true,"visitor_analytics":true,"traffic_sources":true,"country_statistics":true,"device_analytics":true,"custom_events":true,"basic_rest_api":true,"domain_verification":true,"origin_protection":true,"security_notifications":true,"limited_report_sharing":true,"globe_analyze":true,"advanced_geo_analytics":true,"heatmaps":true,"real_time_analytics":true,"live_visitor_logs":true,"advanced_filters":true,"csv_export":true,"pdf_export":true,"scheduled_reports":true,"custom_dashboards":true,"team_collaboration":true,"webhooks":true,"v2_beta":true,"alpha_access":true,"email_integrity":true}'::jsonb,
  '{"marketing":true,"v1":true,"v2_beta":true,"alpha":true}'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    price = EXCLUDED.price,
    price_inr = EXCLUDED.price_inr,
    price_usd = EXCLUDED.price_usd,
    visitor_limit = EXCLUDED.visitor_limit,
    project_limit = EXCLUDED.project_limit,
    allowed_origins_limit = EXCLUDED.allowed_origins_limit,
    monthly_events = EXCLUDED.monthly_events,
    max_projects = EXCLUDED.max_projects,
    storage_limit = EXCLUDED.storage_limit,
    retention_days = EXCLUDED.retention_days,
    allowed_origins = EXCLUDED.allowed_origins,
    refresh_rate = EXCLUDED.refresh_rate,
    live_logs = EXCLUDED.live_logs,
    email_integrity = EXCLUDED.email_integrity,
    share_report = EXCLUDED.share_report,
    team_members_limit = EXCLUDED.team_members_limit,
    share_reports_limit = EXCLUDED.share_reports_limit,
    share_link_expiry_days = EXCLUDED.share_link_expiry_days,
    api_requests_per_minute = EXCLUDED.api_requests_per_minute,
    ingestion_events_per_second = EXCLUDED.ingestion_events_per_second,
    ingestion_burst = EXCLUDED.ingestion_burst,
    description = EXCLUDED.description,
    features = EXCLUDED.features,
    limits = EXCLUDED.limits,
    entitlements = EXCLUDED.entitlements,
    access = EXCLUDED.access,
    updated_at = now();

-- 2.4 Server-Side Revocable User Sessions
CREATE TABLE IF NOT EXISTS public.user_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    token_id text NOT NULL UNIQUE,
    purpose text NOT NULL DEFAULT 'session',
    user_agent text,
    ip text,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz
);

-- ----------------------------------------------------------------------------
-- 3. Projects, Origins, Members, Invitations & Settings
-- ----------------------------------------------------------------------------

-- 3.1 Projects
CREATE TABLE IF NOT EXISTS public.projects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    user_id uuid,
    owner_id uuid,
    slug text,
    domain text,
    tracking_id text UNIQUE NOT NULL,
    target_url text,
    allowed_origins text,
    environment text NOT NULL DEFAULT 'production',
    description text,
    is_active boolean NOT NULL DEFAULT true,
    tracking_enabled boolean NOT NULL DEFAULT true,
    is_pinned boolean NOT NULL DEFAULT false,
    timezone text DEFAULT 'UTC',
    notifications jsonb DEFAULT '{"trafficSpikes":true,"weeklyDigest":false}'::jsonb,
    plan text,
    share_token text,
    is_public_shared boolean NOT NULL DEFAULT false,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS owner_id uuid,
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS domain text,
  ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'production',
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS tracking_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allowed_origins text,
  ADD COLUMN IF NOT EXISTS share_token text,
  ADD COLUMN IF NOT EXISTS is_public_shared boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_pinned boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS timezone text DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS notifications jsonb DEFAULT '{"trafficSpikes":true,"weeklyDigest":false}'::jsonb,
  ADD COLUMN IF NOT EXISTS plan text,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

UPDATE public.projects
SET
  owner_id = COALESCE(owner_id, user_id),
  domain = COALESCE(domain, target_url, 'localhost'),
  slug = COALESCE(slug, lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g')), id::text),
  is_pinned = COALESCE(is_pinned, false)
WHERE slug IS NULL OR owner_id IS NULL OR is_pinned IS NULL;

ALTER TABLE public.projects
  ALTER COLUMN is_pinned SET DEFAULT false,
  ALTER COLUMN is_pinned SET NOT NULL;

DROP TRIGGER IF EXISTS trigger_projects_updated_at ON public.projects;
CREATE TRIGGER trigger_projects_updated_at
BEFORE UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 3.2 Project Members
CREATE TABLE IF NOT EXISTS public.project_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('owner', 'admin', 'editor', 'analyst', 'viewer')),
    status text NOT NULL DEFAULT 'active',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(project_id, user_id)
);

ALTER TABLE public.project_members
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

ALTER TABLE public.project_members
  DROP CONSTRAINT IF EXISTS project_members_role_check;
ALTER TABLE public.project_members
  ADD CONSTRAINT project_members_role_check
  CHECK (role IN ('owner', 'admin', 'editor', 'analyst', 'viewer'));

-- 3.3 Project Invitations
CREATE TABLE IF NOT EXISTS public.project_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    invited_by uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    invited_email text NOT NULL,
    role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'analyst', 'viewer')),
    token_hash text NOT NULL UNIQUE,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'revoked', 'expired')),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
    responded_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 3.4 Project Origins (DNS TXT & .well-known file verification)
CREATE TABLE IF NOT EXISTS public.project_origins (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    origin text NOT NULL,
    hostname text NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'blocked')),
    verification_method text CHECK (verification_method IN ('dns_txt', 'file', 'legacy_migration')),
    verification_token text NOT NULL,
    verified_at timestamptz,
    blocked_at timestamptz,
    last_checked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(project_id, origin)
);

DROP TRIGGER IF EXISTS trigger_project_origins_updated_at ON public.project_origins;
CREATE TRIGGER trigger_project_origins_updated_at
BEFORE UPDATE ON public.project_origins
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 3.5 Project Settings
CREATE TABLE IF NOT EXISTS public.project_settings (
    project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
    tracking_enabled boolean NOT NULL DEFAULT true,
    anonymize_ip boolean NOT NULL DEFAULT true,
    respect_dnt boolean NOT NULL DEFAULT true,
    session_timeout_minutes integer NOT NULL DEFAULT 30,
    retention_days integer NOT NULL DEFAULT 365,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trigger_project_settings_updated_at ON public.project_settings;
CREATE TRIGGER trigger_project_settings_updated_at
BEFORE UPDATE ON public.project_settings
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

INSERT INTO public.project_settings (project_id, tracking_enabled, anonymize_ip, respect_dnt, session_timeout_minutes, retention_days)
SELECT id, COALESCE(is_active, true), true, true, 30, 365
FROM public.projects
ON CONFLICT (project_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. Analytics Core: Visitors, Sessions, Page Views, Events, Daily & Dedup
-- ----------------------------------------------------------------------------

-- 4.1 Visitors
CREATE TABLE IF NOT EXISTS public.visitors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid,
    project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
    session_id text,
    ip_address text,
    user_agent text,
    page_url text,
    referrer text,
    device_type text,
    browser text,
    browser_version text,
    os text,
    operating_system text,
    operating_system_version text,
    country text,
    country_code text,
    country_name text,
    city text,
    region text,
    language text,
    visitor_hash text,
    is_active boolean NOT NULL DEFAULT true,
    first_seen_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.visitors
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS visitor_hash text,
  ADD COLUMN IF NOT EXISTS country_code text,
  ADD COLUMN IF NOT EXISTS country_name text,
  ADD COLUMN IF NOT EXISTS region text,
  ADD COLUMN IF NOT EXISTS browser_version text,
  ADD COLUMN IF NOT EXISTS operating_system text,
  ADD COLUMN IF NOT EXISTS operating_system_version text,
  ADD COLUMN IF NOT EXISTS language text,
  ADD COLUMN IF NOT EXISTS first_seen_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();

UPDATE public.visitors
SET
  country_name = COALESCE(country_name, country),
  operating_system = COALESCE(operating_system, os),
  last_seen_at = COALESCE(last_seen_at, last_seen, created_at),
  first_seen_at = COALESCE(first_seen_at, created_at),
  visitor_hash = COALESCE(visitor_hash, md5(COALESCE(ip_address, '') || COALESCE(user_agent, '') || COALESCE(project_id::text, '')))
WHERE visitor_hash IS NULL;

-- 4.2 Sessions
CREATE TABLE IF NOT EXISTS public.sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    visitor_id uuid REFERENCES public.visitors(id) ON DELETE CASCADE,
    session_id text NOT NULL,
    started_at timestamptz NOT NULL DEFAULT now(),
    ended_at timestamptz,
    last_activity_at timestamptz NOT NULL DEFAULT now(),
    duration_seconds integer DEFAULT 0,
    page_views integer NOT NULL DEFAULT 1,
    event_count integer NOT NULL DEFAULT 0,
    entry_page text,
    exit_page text,
    referrer text,
    utm_source text,
    utm_medium text,
    utm_campaign text,
    device_type text,
    browser text,
    operating_system text,
    country_code text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(project_id, session_id)
);

-- 4.3 Page Views
CREATE TABLE IF NOT EXISTS public.page_views (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid,
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    visitor_id uuid REFERENCES public.visitors(id) ON DELETE SET NULL,
    session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL,
    page_url text,
    path text,
    url text,
    title text,
    referrer text,
    viewed_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.page_views
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS path text,
  ADD COLUMN IF NOT EXISTS url text,
  ADD COLUMN IF NOT EXISTS referrer text,
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS viewed_at timestamptz NOT NULL DEFAULT now();

-- 4.4 Custom Events
CREATE TABLE IF NOT EXISTS public.events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    visitor_id uuid REFERENCES public.visitors(id) ON DELETE SET NULL,
    session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL,
    event_name text NOT NULL,
    event_category text,
    page_path text,
    properties jsonb DEFAULT '{}'::jsonb,
    occurred_at timestamptz NOT NULL DEFAULT now()
);

-- 4.5 Daily Aggregates
CREATE TABLE IF NOT EXISTS public.analytics_daily (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    date date NOT NULL,
    visitors bigint NOT NULL DEFAULT 0,
    sessions bigint NOT NULL DEFAULT 0,
    page_views bigint NOT NULL DEFAULT 0,
    events bigint NOT NULL DEFAULT 0,
    UNIQUE(project_id, date)
);

-- 4.6 Event Idempotency Deduplication
CREATE TABLE IF NOT EXISTS public.ingested_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    event_id text NOT NULL,
    month text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(project_id, event_id)
);

-- ----------------------------------------------------------------------------
-- 5. Operational Tables: API Keys, Alerts, Counters, Usages, Payments, Logs,
--    Shared Reports, Webhooks, Scheduled Reports, Custom Dashboards, Alpha
-- ----------------------------------------------------------------------------

-- 5.1 API Keys
CREATE TABLE IF NOT EXISTS public.api_keys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    name text NOT NULL,
    key_prefix text NOT NULL,
    key_hash text NOT NULL,
    last_used_at timestamptz,
    expires_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 5.2 Alerts & Alert Events
CREATE TABLE IF NOT EXISTS public.alerts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    name text NOT NULL,
    metric text NOT NULL,
    condition text NOT NULL,
    threshold numeric,
    enabled boolean NOT NULL DEFAULT true,
    last_triggered_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trigger_alerts_updated_at ON public.alerts;
CREATE TRIGGER trigger_alerts_updated_at
BEFORE UPDATE ON public.alerts
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TABLE IF NOT EXISTS public.alert_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    alert_id uuid NOT NULL REFERENCES public.alerts(id) ON DELETE CASCADE,
    triggered_at timestamptz NOT NULL DEFAULT now(),
    metric_value numeric,
    message text
);

-- 5.3 Counters
CREATE TABLE IF NOT EXISTS public.counters (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    key text NOT NULL DEFAULT 'visits',
    count bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(project_id, key)
);

-- 5.4 Usages (compatible with live (project_id, month, views) & legacy fields)
CREATE TABLE IF NOT EXISTS public.usages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
    project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
    month text,
    views bigint NOT NULL DEFAULT 0,
    event_type text NOT NULL DEFAULT 'event',
    count bigint NOT NULL DEFAULT 0,
    period text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'),
    period_start timestamptz,
    period_end timestamptz,
    shared_reports_created integer NOT NULL DEFAULT 0,
    alerts_sent jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.usages
  ADD COLUMN IF NOT EXISTS month text,
  ADD COLUMN IF NOT EXISTS views bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS shared_reports_created integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS alerts_sent jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 5.5 Payments
CREATE TABLE IF NOT EXISTS public.payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
    amount numeric NOT NULL,
    currency text NOT NULL DEFAULT 'USD',
    status text NOT NULL DEFAULT 'paid',
    method text NOT NULL DEFAULT 'razorpay',
    plan_id text,
    provider_payment_id text,
    provider_order_id text,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 5.6 Activity & Audit Logs
CREATE TABLE IF NOT EXISTS public.activity_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
    project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
    action text NOT NULL,
    details text,
    status text DEFAULT 'success',
    ip_address text,
    session_id text,
    resource text,
    user_agent text,
    entity_type text,
    entity_id text,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS details text,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'success',
  ADD COLUMN IF NOT EXISTS ip_address text,
  ADD COLUMN IF NOT EXISTS session_id text,
  ADD COLUMN IF NOT EXISTS resource text,
  ADD COLUMN IF NOT EXISTS user_agent text,
  ADD COLUMN IF NOT EXISTS entity_type text,
  ADD COLUMN IF NOT EXISTS entity_id text,
  ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
    action text NOT NULL,
    target text,
    metadata jsonb DEFAULT '{}'::jsonb,
    details jsonb DEFAULT '{}'::jsonb,
    ip_address text,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS target text,
  ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;

-- 5.7 Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    title text NOT NULL,
    message text NOT NULL,
    type text NOT NULL DEFAULT 'info',
    is_read boolean NOT NULL DEFAULT false,
    action_url text,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false;

-- 5.8 Shared Reports
CREATE TABLE IF NOT EXISTS public.shared_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    month text NOT NULL,
    token_hash text NOT NULL UNIQUE,
    report_title text,
    range_key text NOT NULL DEFAULT '7d',
    snapshot_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 5.9 Alpha Feature Usage
CREATE TABLE IF NOT EXISTS public.alpha_feature_usage (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    feature_key text NOT NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 5.10 Webhooks & Webhook Deliveries
CREATE TABLE IF NOT EXISTS public.webhooks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    url text NOT NULL,
    events text[] NOT NULL DEFAULT ARRAY['event.tracked', 'security.alert'],
    secret_hash text NOT NULL,
    secret_prefix text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    last_triggered_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trigger_webhooks_updated_at ON public.webhooks;
CREATE TRIGGER trigger_webhooks_updated_at
BEFORE UPDATE ON public.webhooks
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TABLE IF NOT EXISTS public.webhook_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    webhook_id uuid NOT NULL REFERENCES public.webhooks(id) ON DELETE CASCADE,
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    event_type text NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed')),
    attempt_count integer NOT NULL DEFAULT 1,
    http_status integer,
    error_message text,
    next_retry_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 5.11 Scheduled Reports & Custom Dashboards
CREATE TABLE IF NOT EXISTS public.scheduled_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    recipient_email text NOT NULL,
    cadence text NOT NULL DEFAULT 'weekly' CHECK (cadence IN ('daily', 'weekly', 'monthly')),
    format text NOT NULL DEFAULT 'pdf' CHECK (format IN ('csv', 'pdf')),
    is_active boolean NOT NULL DEFAULT true,
    last_sent_at timestamptz,
    last_status text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.custom_dashboards (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    name text NOT NULL,
    layout jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_org_wide boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trigger_custom_dashboards_updated_at ON public.custom_dashboards;
CREATE TRIGGER trigger_custom_dashboards_updated_at
BEFORE UPDATE ON public.custom_dashboards
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Performance Indexes, Uniqueness & Foreign Key Coverage
-- ----------------------------------------------------------------------------

-- Foreign key covering indexes
CREATE INDEX IF NOT EXISTS activity_logs_user_id_idx ON public.activity_logs(user_id);
CREATE INDEX IF NOT EXISTS counters_project_id_idx ON public.counters(project_id);
CREATE INDEX IF NOT EXISTS events_session_id_idx ON public.events(session_id);
CREATE INDEX IF NOT EXISTS events_visitor_id_idx ON public.events(visitor_id);
CREATE INDEX IF NOT EXISTS page_views_visitor_id_idx ON public.page_views(visitor_id);
CREATE INDEX IF NOT EXISTS page_views_user_id_idx ON public.page_views(user_id);
CREATE INDEX IF NOT EXISTS usages_project_id_idx ON public.usages(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_usages_project_month_unique
  ON public.usages(project_id, month)
  WHERE project_id IS NOT NULL AND month IS NOT NULL;

-- Projects & Origins & Invitations
CREATE INDEX IF NOT EXISTS projects_user_archived_idx ON public.projects(user_id, archived_at);
CREATE INDEX IF NOT EXISTS idx_projects_user_pinned ON public.projects(user_id, is_pinned, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_origins_project_status ON public.project_origins(project_id, status);
CREATE INDEX IF NOT EXISTS project_invitations_project_status_idx ON public.project_invitations(project_id, status);
CREATE INDEX IF NOT EXISTS project_invitations_email_status_idx ON public.project_invitations(lower(invited_email), status);

-- User sessions
CREATE INDEX IF NOT EXISTS idx_user_sessions_token_id ON public.user_sessions(token_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON public.user_sessions(user_id, purpose);

-- Page views
CREATE INDEX IF NOT EXISTS page_views_project_time_idx ON public.page_views(project_id, viewed_at DESC);
CREATE INDEX IF NOT EXISTS page_views_project_path_idx ON public.page_views(project_id, path);
CREATE INDEX IF NOT EXISTS page_views_project_path_time_idx ON public.page_views(project_id, path, created_at DESC);
CREATE INDEX IF NOT EXISTS page_views_session_idx ON public.page_views(session_id);

-- Events
CREATE INDEX IF NOT EXISTS events_project_time_idx ON public.events(project_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS events_project_name_idx ON public.events(project_id, event_name);
CREATE INDEX IF NOT EXISTS events_properties_idx ON public.events USING gin(properties);

-- Sessions
CREATE INDEX IF NOT EXISTS sessions_project_last_activity_idx ON public.sessions(project_id, last_activity_at DESC);
CREATE INDEX IF NOT EXISTS sessions_project_started_idx ON public.sessions(project_id, started_at DESC);
CREATE INDEX IF NOT EXISTS sessions_visitor_idx ON public.sessions(visitor_id);
CREATE INDEX IF NOT EXISTS sessions_project_utm_idx ON public.sessions(project_id, utm_source, utm_medium, utm_campaign);

-- Visitors
CREATE INDEX IF NOT EXISTS visitors_project_last_seen_idx ON public.visitors(project_id, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS visitors_project_hash_idx ON public.visitors(project_id, visitor_hash);
CREATE INDEX IF NOT EXISTS visitors_project_country_device_idx ON public.visitors(project_id, country, device_type, last_seen DESC);
CREATE INDEX IF NOT EXISTS visitors_project_browser_os_idx ON public.visitors(project_id, browser, os);
CREATE INDEX IF NOT EXISTS visitors_user_id_idx ON public.visitors(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS visitors_session_id_key ON public.visitors(session_id);

-- Operational & Quota Tables
CREATE INDEX IF NOT EXISTS api_keys_project_idx ON public.api_keys(project_id);
CREATE INDEX IF NOT EXISTS alerts_project_idx ON public.alerts(project_id);
CREATE INDEX IF NOT EXISTS alert_events_alert_time_idx ON public.alert_events(alert_id, triggered_at DESC);
CREATE INDEX IF NOT EXISTS idx_ingested_events_created_at ON public.ingested_events(created_at);
CREATE INDEX IF NOT EXISTS idx_shared_reports_project_month ON public.shared_reports(project_id, month);
CREATE INDEX IF NOT EXISTS idx_shared_reports_user_month ON public.shared_reports(user_id, month);
CREATE INDEX IF NOT EXISTS idx_shared_reports_expires ON public.shared_reports(expires_at);
CREATE INDEX IF NOT EXISTS idx_alpha_feature_usage_user_time ON public.alpha_feature_usage(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhooks_project_active ON public.webhooks(project_id, is_active);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_webhook_time ON public.webhook_deliveries(webhook_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_action_time ON public.audit_logs(user_id, action, created_at DESC);

-- ----------------------------------------------------------------------------
-- 7. RPC Functions (Aligned to Migration 20261008 & 20261128 Return Types)
-- ----------------------------------------------------------------------------

-- Helper: has_project_access
CREATE OR REPLACE FUNCTION public.has_project_access(p_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = p_id
      AND (
        p.owner_id = (SELECT auth.uid())
        OR p.user_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.project_members pm
          WHERE pm.project_id = p.id AND pm.user_id = (SELECT auth.uid())
        )
      )
  );
$$;

-- Counter increment
CREATE OR REPLACE FUNCTION public.increment_project_counter(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.counters
  SET count = count + 1, updated_at = pg_catalog.now()
  WHERE project_id = p_id;
END;
$$;

-- 7.1 Dashboard Summary
CREATE OR REPLACE FUNCTION public.get_dashboard_summary(
    p_project_id uuid,
    p_start timestamptz,
    p_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_views bigint := 0;
    v_visitors bigint := 0;
    v_sessions bigint := 0;
    v_events bigint := 0;
    v_bounce_rate numeric := 0;
    v_avg_duration numeric := 0;
    v_result jsonb;
BEGIN
    SELECT COALESCE(COUNT(*), 0)
    INTO v_views
    FROM public.page_views
    WHERE (p_project_id IS NULL OR project_id = p_project_id)
      AND viewed_at >= p_start AND viewed_at <= p_end;

    SELECT
        COALESCE(COUNT(*), 0),
        COALESCE(COUNT(DISTINCT visitor_id), 0),
        COALESCE(ROUND((COUNT(*) FILTER (WHERE page_views <= 1)::numeric / NULLIF(COUNT(*), 0)) * 100, 1), 0),
        COALESCE(ROUND(AVG(duration_seconds)::numeric, 0), 0)
    INTO v_sessions, v_visitors, v_bounce_rate, v_avg_duration
    FROM public.sessions
    WHERE (p_project_id IS NULL OR project_id = p_project_id)
      AND started_at >= p_start AND started_at <= p_end;

    IF v_visitors = 0 THEN
        SELECT COALESCE(COUNT(DISTINCT id), 0)
        INTO v_visitors
        FROM public.visitors
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
          AND created_at >= p_start AND created_at <= p_end;
    END IF;

    SELECT COALESCE(COUNT(*), 0)
    INTO v_events
    FROM public.events
    WHERE (p_project_id IS NULL OR project_id = p_project_id)
      AND occurred_at >= p_start AND occurred_at <= p_end;

    v_result := jsonb_build_object(
        'page_views', v_views,
        'visitors', v_visitors,
        'sessions', v_sessions,
        'events', v_events,
        'bounce_rate', v_bounce_rate,
        'average_session_seconds', v_avg_duration
    );

    RETURN v_result;
END;
$$;

-- 7.2 Dashboard Comparison
CREATE OR REPLACE FUNCTION public.get_dashboard_comparison(
    p_project_id uuid,
    p_start timestamptz,
    p_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_duration interval;
    v_prev_start timestamptz;
    v_prev_end timestamptz;
    v_cur jsonb;
    v_prev jsonb;
    v_change jsonb;
    v_cur_views numeric; v_prev_views numeric;
    v_cur_vis numeric; v_prev_vis numeric;
    v_cur_sess numeric; v_prev_sess numeric;
    v_cur_evt numeric; v_prev_evt numeric;
    v_cur_bounce numeric; v_prev_bounce numeric;
    v_cur_avg numeric; v_prev_avg numeric;
BEGIN
    v_duration := p_end - p_start;
    v_prev_end := p_start;
    v_prev_start := p_start - v_duration;

    v_cur := public.get_dashboard_summary(p_project_id, p_start, p_end);
    v_prev := public.get_dashboard_summary(p_project_id, v_prev_start, v_prev_end);

    v_cur_views := (v_cur->>'page_views')::numeric;
    v_prev_views := (v_prev->>'page_views')::numeric;
    v_cur_vis := (v_cur->>'visitors')::numeric;
    v_prev_vis := (v_prev->>'visitors')::numeric;
    v_cur_sess := (v_cur->>'sessions')::numeric;
    v_prev_sess := (v_prev->>'sessions')::numeric;
    v_cur_evt := (v_cur->>'events')::numeric;
    v_prev_evt := (v_prev->>'events')::numeric;
    v_cur_bounce := (v_cur->>'bounce_rate')::numeric;
    v_prev_bounce := (v_prev->>'bounce_rate')::numeric;
    v_cur_avg := (v_cur->>'average_session_seconds')::numeric;
    v_prev_avg := (v_prev->>'average_session_seconds')::numeric;

    v_change := jsonb_build_object(
        'page_views', CASE WHEN v_prev_views > 0 THEN ROUND(((v_cur_views - v_prev_views) / v_prev_views) * 100, 1) ELSE 0 END,
        'visitors', CASE WHEN v_prev_vis > 0 THEN ROUND(((v_cur_vis - v_prev_vis) / v_prev_vis) * 100, 1) ELSE 0 END,
        'sessions', CASE WHEN v_prev_sess > 0 THEN ROUND(((v_cur_sess - v_prev_sess) / v_prev_sess) * 100, 1) ELSE 0 END,
        'events', CASE WHEN v_prev_evt > 0 THEN ROUND(((v_cur_evt - v_prev_evt) / v_prev_evt) * 100, 1) ELSE 0 END,
        'bounce_rate', ROUND(v_cur_bounce - v_prev_bounce, 1),
        'average_session_seconds', CASE WHEN v_prev_avg > 0 THEN ROUND(((v_cur_avg - v_prev_avg) / v_prev_avg) * 100, 1) ELSE 0 END
    );

    RETURN jsonb_build_object(
        'current', v_cur,
        'previous', v_prev,
        'change', v_change
    );
END;
$$;

-- 7.3 Visitors Timeseries
CREATE OR REPLACE FUNCTION public.get_visitors_timeseries(
    p_project_id uuid,
    p_start timestamptz,
    p_end timestamptz,
    p_interval text DEFAULT 'hour'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_points jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_points
    FROM (
        SELECT
            date_trunc(p_interval, viewed_at) AS timestamp,
            COUNT(DISTINCT visitor_id) AS visitors,
            COUNT(DISTINCT session_id) AS sessions,
            COUNT(*) AS page_views
        FROM public.page_views
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
          AND viewed_at >= p_start AND viewed_at <= p_end
        GROUP BY 1
        ORDER BY 1 ASC
    ) t;

    RETURN v_points;
END;
$$;

-- 7.4 Live Visitors
CREATE OR REPLACE FUNCTION public.get_live_visitors(
    p_project_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_cutoff timestamptz;
    v_count integer := 0;
    v_pages jsonb;
    v_recent jsonb;
BEGIN
    v_cutoff := pg_catalog.now() - interval '5 minutes';

    SELECT COUNT(DISTINCT id)
    INTO v_count
    FROM public.visitors
    WHERE (p_project_id IS NULL OR project_id = p_project_id)
      AND is_active = true
      AND (last_seen_at >= v_cutoff OR last_seen >= v_cutoff);

    SELECT COALESCE(jsonb_agg(row_to_json(p)), '[]'::jsonb)
    INTO v_pages
    FROM (
        SELECT
            COALESCE(page_url, '/') AS path,
            COUNT(*) AS visitors
        FROM public.visitors
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
          AND is_active = true
          AND (last_seen_at >= v_cutoff OR last_seen >= v_cutoff)
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 10
    ) p;

    SELECT COALESCE(jsonb_agg(row_to_json(r)), '[]'::jsonb)
    INTO v_recent
    FROM (
        SELECT
            id,
            COALESCE(country_name, country, 'Unknown') AS country,
            COALESCE(city, 'Unknown') AS city,
            COALESCE(device_type, 'desktop') AS device_type,
            COALESCE(browser, 'Unknown') AS browser,
            COALESCE(operating_system, os, 'Unknown') AS operating_system,
            page_url,
            COALESCE(last_seen_at, last_seen) AS timestamp
        FROM public.visitors
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
        ORDER BY COALESCE(last_seen_at, last_seen) DESC
        LIMIT 20
    ) r;

    RETURN jsonb_build_object(
        'active_visitors', v_count,
        'pages', v_pages,
        'recent_visitors', v_recent
    );
END;
$$;

-- 7.5 Traffic Sources
CREATE OR REPLACE FUNCTION public.get_traffic_sources(
    p_project_id uuid,
    p_start timestamptz,
    p_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_sources jsonb;
BEGIN
    WITH raw_sources AS (
        SELECT
            CASE
                WHEN referrer IS NULL OR referrer = '' OR referrer ILIKE '%direct%' THEN 'Direct'
                WHEN referrer ILIKE '%google%' THEN 'Google'
                WHEN referrer ILIKE '%bing%' THEN 'Bing'
                WHEN referrer ILIKE '%duckduckgo%' THEN 'DuckDuckGo'
                WHEN referrer ILIKE '%twitter%' OR referrer ILIKE '%t.co%' OR referrer ILIKE '%x.com%' THEN 'Twitter / X'
                WHEN referrer ILIKE '%linkedin%' THEN 'LinkedIn'
                WHEN referrer ILIKE '%facebook%' OR referrer ILIKE '%instagram%' THEN 'Social'
                WHEN referrer ILIKE '%github%' THEN 'GitHub'
                WHEN referrer ILIKE '%youtube%' THEN 'YouTube'
                ELSE 'Referral'
            END AS source_name,
            COUNT(*) AS hit_count
        FROM public.sessions
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
          AND started_at >= p_start AND started_at <= p_end
        GROUP BY 1
    ),
    sum_total AS (
        SELECT COALESCE(SUM(hit_count), 0) AS total_hits FROM raw_sources
    )
    SELECT COALESCE(jsonb_agg(row_to_json(s)), '[]'::jsonb)
    INTO v_sources
    FROM (
        SELECT
            r.source_name AS source,
            r.hit_count AS visitors,
            CASE WHEN st.total_hits > 0 THEN ROUND((r.hit_count::numeric / st.total_hits) * 100, 1) ELSE 0 END AS percentage
        FROM raw_sources r, sum_total st
        ORDER BY r.hit_count DESC
    ) s;

    IF jsonb_array_length(v_sources) = 0 THEN
        WITH raw_v AS (
            SELECT
                CASE
                    WHEN referrer IS NULL OR referrer = '' OR referrer ILIKE '%direct%' THEN 'Direct'
                    WHEN referrer ILIKE '%google%' THEN 'Google'
                    WHEN referrer ILIKE '%bing%' THEN 'Bing'
                    WHEN referrer ILIKE '%github%' THEN 'GitHub'
                    ELSE 'Referral'
                END AS source_name,
                COUNT(*) AS hit_count
            FROM public.visitors
            WHERE (p_project_id IS NULL OR project_id = p_project_id)
              AND created_at >= p_start AND created_at <= p_end
            GROUP BY 1
        ),
        sum_v AS (
            SELECT COALESCE(SUM(hit_count), 0) AS total_hits FROM raw_v
        )
        SELECT COALESCE(jsonb_agg(row_to_json(s)), '[]'::jsonb)
        INTO v_sources
        FROM (
            SELECT
                r.source_name AS source,
                r.hit_count AS visitors,
                CASE WHEN st.total_hits > 0 THEN ROUND((r.hit_count::numeric / st.total_hits) * 100, 1) ELSE 0 END AS percentage
            FROM raw_v r, sum_v st
            ORDER BY r.hit_count DESC
        ) s;
    END IF;

    RETURN v_sources;
END;
$$;

-- 7.6 Top Pages
CREATE OR REPLACE FUNCTION public.get_top_pages(
    p_project_id uuid,
    p_start timestamptz,
    p_end timestamptz,
    p_limit int DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_pages jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_pages
    FROM (
        SELECT
            COALESCE(path, page_url, '/') AS path,
            MAX(COALESCE(title, 'Untitled Page')) AS title,
            COUNT(*) AS views,
            COUNT(DISTINCT visitor_id) AS unique_visitors
        FROM public.page_views
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
          AND viewed_at >= p_start AND viewed_at <= p_end
        GROUP BY 1
        ORDER BY views DESC
        LIMIT p_limit
    ) t;

    RETURN v_pages;
END;
$$;

-- 7.7 Geography
CREATE OR REPLACE FUNCTION public.get_geography(
    p_project_id uuid,
    p_start timestamptz,
    p_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_geo jsonb;
BEGIN
    WITH geo_counts AS (
        SELECT
            COALESCE(country_name, country, 'Unknown') AS country,
            COALESCE(country_code, 'UN') AS country_code,
            COUNT(*) AS visitors
        FROM public.visitors
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
          AND created_at >= p_start AND created_at <= p_end
        GROUP BY 1, 2
    ),
    geo_total AS (
        SELECT COALESCE(SUM(visitors), 0) AS total_visitors FROM geo_counts
    )
    SELECT COALESCE(jsonb_agg(row_to_json(g)), '[]'::jsonb)
    INTO v_geo
    FROM (
        SELECT
            gc.country,
            gc.country_code,
            gc.visitors,
            CASE WHEN gt.total_visitors > 0 THEN ROUND((gc.visitors::numeric / gt.total_visitors) * 100, 1) ELSE 0 END AS percentage
        FROM geo_counts gc, geo_total gt
        ORDER BY gc.visitors DESC
    ) g;

    RETURN v_geo;
END;
$$;

-- 7.8 Devices
CREATE OR REPLACE FUNCTION public.get_devices(
    p_project_id uuid,
    p_start timestamptz,
    p_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_devices jsonb;
BEGIN
    WITH device_counts AS (
        SELECT
            COALESCE(device_type, 'desktop') AS device_type,
            COUNT(*) AS visitors
        FROM public.visitors
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
          AND created_at >= p_start AND created_at <= p_end
        GROUP BY 1
    ),
    device_total AS (
        SELECT COALESCE(SUM(visitors), 0) AS total_visitors FROM device_counts
    )
    SELECT COALESCE(jsonb_agg(row_to_json(d)), '[]'::jsonb)
    INTO v_devices
    FROM (
        SELECT
            INITCAP(dc.device_type) AS device_type,
            dc.visitors,
            CASE WHEN dt.total_visitors > 0 THEN ROUND((dc.visitors::numeric / dt.total_visitors) * 100, 1) ELSE 0 END AS percentage
        FROM device_counts dc, device_total dt
        ORDER BY dc.visitors DESC
    ) d;

    RETURN v_devices;
END;
$$;

-- 7.9 Browsers
CREATE OR REPLACE FUNCTION public.get_browsers(
    p_project_id uuid,
    p_start timestamptz,
    p_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_browsers jsonb;
BEGIN
    WITH browser_counts AS (
        SELECT
            COALESCE(browser, 'Other') AS browser,
            COUNT(*) AS visitors
        FROM public.visitors
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
          AND created_at >= p_start AND created_at <= p_end
        GROUP BY 1
    ),
    browser_total AS (
        SELECT COALESCE(SUM(visitors), 0) AS total_visitors FROM browser_counts
    )
    SELECT COALESCE(jsonb_agg(row_to_json(b)), '[]'::jsonb)
    INTO v_browsers
    FROM (
        SELECT
            bc.browser,
            bc.visitors,
            CASE WHEN bt.total_visitors > 0 THEN ROUND((bc.visitors::numeric / bt.total_visitors) * 100, 1) ELSE 0 END AS percentage
        FROM browser_counts bc, browser_total bt
        ORDER BY bc.visitors DESC
    ) b;

    RETURN v_browsers;
END;
$$;

-- 7.10 Operating Systems
CREATE OR REPLACE FUNCTION public.get_operating_systems(
    p_project_id uuid,
    p_start timestamptz,
    p_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_os jsonb;
BEGIN
    WITH os_counts AS (
        SELECT
            COALESCE(operating_system, os, 'Other') AS operating_system,
            COUNT(*) AS visitors
        FROM public.visitors
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
          AND created_at >= p_start AND created_at <= p_end
        GROUP BY 1
    ),
    os_total AS (
        SELECT COALESCE(SUM(visitors), 0) AS total_visitors FROM os_counts
    )
    SELECT COALESCE(jsonb_agg(row_to_json(o)), '[]'::jsonb)
    INTO v_os
    FROM (
        SELECT
            oc.operating_system,
            oc.visitors,
            CASE WHEN ot.total_visitors > 0 THEN ROUND((oc.visitors::numeric / ot.total_visitors) * 100, 1) ELSE 0 END AS percentage
        FROM os_counts oc, os_total ot
        ORDER BY oc.visitors DESC
    ) o;

    RETURN v_os;
END;
$$;

-- 7.11 Custom Events Summary
CREATE OR REPLACE FUNCTION public.get_event_summary(
    p_project_id uuid,
    p_start timestamptz,
    p_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_events jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(row_to_json(e)), '[]'::jsonb)
    INTO v_events
    FROM (
        SELECT
            event_name,
            COUNT(*) AS count,
            COUNT(DISTINCT visitor_id) AS unique_visitors,
            MAX(occurred_at) AS last_triggered
        FROM public.events
        WHERE (p_project_id IS NULL OR project_id = p_project_id)
          AND occurred_at >= p_start AND occurred_at <= p_end
        GROUP BY 1
        ORDER BY count DESC
    ) e;

    RETURN v_events;
END;
$$;

-- 7.12 Atomic Monthly Event Quota RPC
CREATE OR REPLACE FUNCTION public.consume_monthly_event_quota(
    p_user_id uuid,
    p_project_id uuid,
    p_month text,
    p_limit bigint,
    p_event_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_dedup_inserted integer := 0;
    v_total bigint := 0;
    v_new_total bigint := 0;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtext('quota:' || p_user_id::text || ':' || p_month));

    IF p_event_id IS NOT NULL AND length(trim(p_event_id)) > 0 THEN
        INSERT INTO public.ingested_events (project_id, event_id, month)
        VALUES (p_project_id, trim(p_event_id), p_month)
        ON CONFLICT (project_id, event_id) DO NOTHING;

        GET DIAGNOSTICS v_dedup_inserted = ROW_COUNT;
        IF v_dedup_inserted = 0 THEN
            SELECT COALESCE(SUM(u.views), 0)
            INTO v_total
            FROM public.usages u
            JOIN public.projects p ON p.id = u.project_id
            WHERE (p.user_id = p_user_id OR p.owner_id = p_user_id)
              AND u.month = p_month;

            RETURN jsonb_build_object(
                'allowed', true,
                'duplicate', true,
                'current_total', v_total,
                'limit', p_limit
            );
        END IF;
    END IF;

    SELECT COALESCE(SUM(u.views), 0)
    INTO v_total
    FROM public.usages u
    JOIN public.projects p ON p.id = u.project_id
    WHERE (p.user_id = p_user_id OR p.owner_id = p_user_id)
      AND u.month = p_month;

    IF v_total >= p_limit THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'duplicate', false,
            'current_total', v_total,
            'limit', p_limit
        );
    END IF;

    INSERT INTO public.usages (project_id, month, views, updated_at)
    VALUES (p_project_id, p_month, 1, pg_catalog.now())
    ON CONFLICT (project_id, month) WHERE project_id IS NOT NULL AND month IS NOT NULL
    DO UPDATE SET
        views = public.usages.views + 1,
        updated_at = pg_catalog.now();

    v_new_total := v_total + 1;

    RETURN jsonb_build_object(
        'allowed', true,
        'duplicate', false,
        'current_total', v_new_total,
        'limit', p_limit
    );
END;
$$;

-- 7.13 Atomic Shared Report Monthly Quota Check RPC
CREATE OR REPLACE FUNCTION public.check_shared_report_quota(
    p_user_id uuid,
    p_month text,
    p_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_used integer := 0;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtext('share:' || p_user_id::text || ':' || p_month));

    SELECT COALESCE(COUNT(*), 0)::integer
    INTO v_used
    FROM public.shared_reports sr
    WHERE sr.user_id = p_user_id
      AND sr.month = p_month;

    RETURN jsonb_build_object(
        'allowed', v_used < p_limit,
        'used', v_used,
        'limit', p_limit
    );
END;
$$;

-- 7.14 Scheduled UTC Raw-Event Retention Cleanup RPC
CREATE OR REPLACE FUNCTION public.cleanup_expired_analytics(
    p_now timestamptz DEFAULT pg_catalog.now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_deleted_views bigint := 0;
    v_deleted_events bigint := 0;
    v_deleted_sessions bigint := 0;
    v_deleted_visitors bigint := 0;
    v_deleted_dedup bigint := 0;
    v_deleted_reports bigint := 0;
    v_rows bigint := 0;
    v_rec RECORD;
    v_cutoff timestamptz;
BEGIN
    FOR v_rec IN
        SELECT
            p.id AS project_id,
            LEAST(
                COALESCE(ps.retention_days, pl.retention_days, 7),
                COALESCE(pl.retention_days, 7)
            ) AS effective_retention_days
        FROM public.projects p
        LEFT JOIN public.users u ON u.id = COALESCE(p.owner_id, p.user_id)
        LEFT JOIN public.plans pl ON pl.id = COALESCE(
            CASE lower(u.plan)
                WHEN 'free' THEN 'nano'
                WHEN 'basic' THEN 'lite'
                WHEN 'business' THEN 'max'
                ELSE lower(u.plan)
            END,
            'nano'
        )
        LEFT JOIN public.project_settings ps ON ps.project_id = p.id
    LOOP
        v_cutoff := (p_now AT TIME ZONE 'UTC') - make_interval(days => GREATEST(v_rec.effective_retention_days, 1));

        DELETE FROM public.page_views
        WHERE project_id = v_rec.project_id
          AND COALESCE(viewed_at, created_at) < v_cutoff;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted_views := v_deleted_views + v_rows;

        DELETE FROM public.events
        WHERE project_id = v_rec.project_id
          AND occurred_at < v_cutoff;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted_events := v_deleted_events + v_rows;

        DELETE FROM public.sessions
        WHERE project_id = v_rec.project_id
          AND COALESCE(last_activity_at, started_at, created_at) < v_cutoff;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted_sessions := v_deleted_sessions + v_rows;

        DELETE FROM public.visitors
        WHERE project_id = v_rec.project_id
          AND COALESCE(last_seen_at, last_seen, created_at) < v_cutoff;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted_visitors := v_deleted_visitors + v_rows;

        DELETE FROM public.ingested_events
        WHERE project_id = v_rec.project_id
          AND created_at < v_cutoff;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted_dedup := v_deleted_dedup + v_rows;
    END LOOP;

    DELETE FROM public.shared_reports
    WHERE expires_at < p_now - interval '30 days';
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_deleted_reports := v_rows;

    RETURN jsonb_build_object(
        'page_views_deleted', v_deleted_views,
        'events_deleted', v_deleted_events,
        'sessions_deleted', v_deleted_sessions,
        'visitors_deleted', v_deleted_visitors,
        'dedup_deleted', v_deleted_dedup,
        'expired_reports_purged', v_deleted_reports,
        'executed_at', p_now
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. Row Level Security, Policies & Grants
-- ----------------------------------------------------------------------------

ALTER TABLE IF EXISTS public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.project_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.project_origins ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.project_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.visitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.page_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.analytics_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.ingested_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.alert_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.usages ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payments FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS payments_service_role_only ON public.payments;
CREATE POLICY payments_service_role_only ON public.payments
  FOR ALL TO service_role USING (true) WITH CHECK (true);
ALTER TABLE IF EXISTS public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.shared_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.alpha_feature_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.webhook_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.scheduled_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.custom_dashboards ENABLE ROW LEVEL SECURITY;

-- 8.1 Users
DROP POLICY IF EXISTS "Users can view own account" ON public.users;
DROP POLICY IF EXISTS "Users can update own account" ON public.users;
DROP POLICY IF EXISTS "Users can view and edit their own user record" ON public.users;
CREATE POLICY "Users can view and edit their own user record"
  ON public.users FOR ALL
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- 8.2 User Sessions
DROP POLICY IF EXISTS "Users can view their own sessions" ON public.user_sessions;
CREATE POLICY "Users can view their own sessions"
  ON public.user_sessions FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can revoke their own sessions" ON public.user_sessions;
CREATE POLICY "Users can revoke their own sessions"
  ON public.user_sessions FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 8.3 Profiles
DROP POLICY IF EXISTS "Users can view their profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update their profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view and edit their own profile" ON public.profiles;
CREATE POLICY "Users can view and edit their own profile"
  ON public.profiles FOR ALL
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- 8.4 Plans
DROP POLICY IF EXISTS "Plans are viewable by all" ON public.plans;
DROP POLICY IF EXISTS "Allow public read access for plans" ON public.plans;
CREATE POLICY "Allow public read access for plans"
  ON public.plans FOR SELECT
  TO public
  USING (true);

-- 8.5 Projects
DROP POLICY IF EXISTS "Users can view accessible projects" ON public.projects;
CREATE POLICY "Users can view accessible projects"
  ON public.projects FOR SELECT
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.project_members pm
      WHERE pm.project_id = public.projects.id
        AND pm.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can create projects" ON public.projects;
CREATE POLICY "Users can create projects"
  ON public.projects FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    OR user_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS "Owners can update projects" ON public.projects;
CREATE POLICY "Owners can update projects"
  ON public.projects FOR UPDATE
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR user_id = (SELECT auth.uid())
  )
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    OR user_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS "Owners can delete projects" ON public.projects;
CREATE POLICY "Owners can delete projects"
  ON public.projects FOR DELETE
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR user_id = (SELECT auth.uid())
  );

-- 8.6 Project Members
DROP POLICY IF EXISTS "Members can view project membership" ON public.project_members;
CREATE POLICY "Members can view project membership"
  ON public.project_members FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Project owners can insert members" ON public.project_members;
CREATE POLICY "Project owners can insert members"
  ON public.project_members FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_members.project_id
        AND (p.owner_id = (SELECT auth.uid()) OR p.user_id = (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Project owners can update members" ON public.project_members;
CREATE POLICY "Project owners can update members"
  ON public.project_members FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_members.project_id
        AND (p.owner_id = (SELECT auth.uid()) OR p.user_id = (SELECT auth.uid()))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_members.project_id
        AND (p.owner_id = (SELECT auth.uid()) OR p.user_id = (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Project owners can delete members" ON public.project_members;
CREATE POLICY "Project owners can delete members"
  ON public.project_members FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_members.project_id
        AND (p.owner_id = (SELECT auth.uid()) OR p.user_id = (SELECT auth.uid()))
    )
  );

-- 8.7 Project Invitations
DROP POLICY IF EXISTS "Project owners and admins can view invitations" ON public.project_invitations;
CREATE POLICY "Project owners and admins can view invitations"
  ON public.project_invitations FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_id
        AND (p.owner_id = (SELECT auth.uid()) OR p.user_id = (SELECT auth.uid()))
    )
    OR lower(invited_email) = lower(coalesce((SELECT auth.jwt() ->> 'email'), ''))
  );

DROP POLICY IF EXISTS "Project owners can manage invitations" ON public.project_invitations;
CREATE POLICY "Project owners can manage invitations"
  ON public.project_invitations FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_id
        AND (p.owner_id = (SELECT auth.uid()) OR p.user_id = (SELECT auth.uid()))
    )
  );

-- 8.8 Project Origins
DROP POLICY IF EXISTS "Members can view project origins" ON public.project_origins;
CREATE POLICY "Members can view project origins"
  ON public.project_origins FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Owners can manage project origins" ON public.project_origins;
CREATE POLICY "Owners can manage project origins"
  ON public.project_origins FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_origins.project_id
        AND (p.owner_id = (SELECT auth.uid()) OR p.user_id = (SELECT auth.uid()))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_origins.project_id
        AND (p.owner_id = (SELECT auth.uid()) OR p.user_id = (SELECT auth.uid()))
    )
  );

-- 8.9 Project Settings
DROP POLICY IF EXISTS "Members can view project settings" ON public.project_settings;
CREATE POLICY "Members can view project settings"
  ON public.project_settings FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Owners can update project settings" ON public.project_settings;
DROP POLICY IF EXISTS "Project managers can update settings" ON public.project_settings;
CREATE POLICY "Project managers can update settings"
  ON public.project_settings FOR UPDATE
  TO authenticated
  USING (public.has_project_access(project_id))
  WITH CHECK (public.has_project_access(project_id));

-- 8.10 Analytics Data
DROP POLICY IF EXISTS "Members can view project visitors" ON public.visitors;
CREATE POLICY "Members can view project visitors"
  ON public.visitors FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Members can view project sessions" ON public.sessions;
CREATE POLICY "Members can view project sessions"
  ON public.sessions FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Members can view project page views" ON public.page_views;
CREATE POLICY "Members can view project page views"
  ON public.page_views FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Members can view project events" ON public.events;
CREATE POLICY "Members can view project events"
  ON public.events FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Members can view daily analytics" ON public.analytics_daily;
DROP POLICY IF EXISTS "Members can view project daily analytics" ON public.analytics_daily;
CREATE POLICY "Members can view project daily analytics"
  ON public.analytics_daily FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

-- 8.11 API Keys, Alerts, Counters & Usages
DROP POLICY IF EXISTS "Members can view project api keys" ON public.api_keys;
DROP POLICY IF EXISTS "Owners can manage api keys" ON public.api_keys;
DROP POLICY IF EXISTS "Members can manage project API keys" ON public.api_keys;
CREATE POLICY "Members can manage project API keys"
  ON public.api_keys FOR ALL
  TO authenticated
  USING (public.has_project_access(project_id))
  WITH CHECK (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Members can view project alerts" ON public.alerts;
DROP POLICY IF EXISTS "Owners can manage alerts" ON public.alerts;
DROP POLICY IF EXISTS "Members can manage project alerts" ON public.alerts;
CREATE POLICY "Members can manage project alerts"
  ON public.alerts FOR ALL
  TO authenticated
  USING (public.has_project_access(project_id))
  WITH CHECK (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Members can view alert events" ON public.alert_events;
DROP POLICY IF EXISTS "Members can view project alert events" ON public.alert_events;
CREATE POLICY "Members can view project alert events"
  ON public.alert_events FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.alerts a
      WHERE a.id = alert_events.alert_id
        AND public.has_project_access(a.project_id)
    )
  );

DROP POLICY IF EXISTS "Members can view project counters" ON public.counters;
CREATE POLICY "Members can view project counters"
  ON public.counters FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Members can view project usages" ON public.usages;
CREATE POLICY "Members can view project usages"
  ON public.usages FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

-- 8.12 Activity Logs, Audit Logs, Notifications, Shared Reports, Alpha, Webhooks, Reporting
DROP POLICY IF EXISTS "Members can view activity logs" ON public.activity_logs;
CREATE POLICY "Members can view activity logs"
  ON public.activity_logs FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Members can insert activity logs" ON public.activity_logs;
CREATE POLICY "Members can insert activity logs"
  ON public.activity_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Users can view own audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Users can view their own audit logs" ON public.audit_logs;
CREATE POLICY "Users can view their own audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated, anon;

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can manage their own notifications" ON public.notifications;
CREATE POLICY "Users can manage their own notifications"
  ON public.notifications FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Members can view project shared reports" ON public.shared_reports;
CREATE POLICY "Members can view project shared reports"
  ON public.shared_reports FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Owners can manage project shared reports" ON public.shared_reports;
CREATE POLICY "Owners can manage project shared reports"
  ON public.shared_reports FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can view own alpha usage" ON public.alpha_feature_usage;
CREATE POLICY "Users can view own alpha usage"
  ON public.alpha_feature_usage FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Project members can view webhooks" ON public.webhooks;
CREATE POLICY "Project members can view webhooks"
  ON public.webhooks FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Owners can manage webhooks" ON public.webhooks;
CREATE POLICY "Owners can manage webhooks"
  ON public.webhooks FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_id
        AND (p.owner_id = (SELECT auth.uid()) OR p.user_id = (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Project members can view webhook deliveries" ON public.webhook_deliveries;
CREATE POLICY "Project members can view webhook deliveries"
  ON public.webhook_deliveries FOR SELECT
  TO authenticated
  USING (public.has_project_access(project_id));

DROP POLICY IF EXISTS "Users manage own scheduled reports" ON public.scheduled_reports;
CREATE POLICY "Users manage own scheduled reports"
  ON public.scheduled_reports FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users manage own custom dashboards" ON public.custom_dashboards;
CREATE POLICY "Users manage own custom dashboards"
  ON public.custom_dashboards FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- ============================================================================
-- End of Consolidated Local / Fresh-DB Schema Definition
-- ============================================================================

-- Duplicate historical payments must be reconciled before applying this index.
create unique index if not exists payments_provider_payment_unique
    on public.payments (provider_payment_id);

create or replace function public.apply_captured_payment(
    p_user uuid, p_plan text, p_amount numeric, p_payment text, p_order text
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
    insert into public.payments (user_id, amount, currency, status, method,
        plan_id, provider_payment_id, provider_order_id, metadata)
    values (p_user, p_amount, 'INR', 'paid', 'razorpay', p_plan, p_payment,
        p_order, jsonb_build_object('plan', p_plan, 'order_id', p_order))
    on conflict (provider_payment_id) do nothing;
    if not found then
        if exists (select 1 from public.payments where provider_payment_id = p_payment
            and user_id = p_user and plan_id = p_plan and amount = p_amount
            and currency = 'INR' and provider_order_id = p_order and status = 'paid') then
            return false;
        end if;
        raise exception 'Payment conflict';
    end if;
    update public.users set plan = p_plan where id = p_user;
    if not found then raise exception 'Missing customer'; end if;
    return true;
end;
$$;
revoke all on function public.apply_captured_payment(uuid,text,numeric,text,text) from public, anon, authenticated;
grant execute on function public.apply_captured_payment(uuid,text,numeric,text,text) to service_role;


-- ============================================================================
-- Tracking ID Aliases, Regeneration & Migration Registry
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.project_tracking_ids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  tracking_id text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'legacy', 'revoked')),
  is_primary boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_event_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_project_tracking_ids_project_status
  ON public.project_tracking_ids(project_id, status);

CREATE INDEX IF NOT EXISTS idx_project_tracking_ids_tracking_id
  ON public.project_tracking_ids(tracking_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_project_tracking_ids_one_primary
  ON public.project_tracking_ids(project_id)
  WHERE is_primary = true AND status = 'active';

ALTER TABLE public.project_tracking_ids ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project owners and members can view tracking IDs" ON public.project_tracking_ids;
CREATE POLICY "Project owners and members can view tracking IDs"
  ON public.project_tracking_ids
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.projects p
      WHERE p.id = project_tracking_ids.project_id
        AND (
          p.user_id = (SELECT auth.uid())
          OR p.owner_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1
            FROM public.project_members pm
            WHERE pm.project_id = p.id
              AND pm.user_id = (SELECT auth.uid())
              AND pm.status = 'active'
          )
        )
    )
  );

-- Atomic tracking ID regeneration RPC
CREATE OR REPLACE FUNCTION public.regenerate_project_tracking_id(
  p_project_id uuid,
  p_new_tracking_id text,
  p_actor_id uuid,
  p_max_legacy integer DEFAULT 5
)
RETURNS TABLE (
  new_tracking_id text,
  previous_tracking_id text,
  legacy_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_tracking_id text;
  v_legacy_count integer;
BEGIN
  IF p_new_tracking_id IS NULL OR p_new_tracking_id !~ '^trk_[A-Za-z0-9_-]{6,64}$' THEN
    RAISE EXCEPTION 'INVALID_TRACKING_ID';
  END IF;

  -- Lock project row to prevent concurrent regeneration races
  SELECT p.tracking_id
  INTO v_prev_tracking_id
  FROM public.projects p
  WHERE p.id = p_project_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_legacy_count
  FROM public.project_tracking_ids pti
  WHERE pti.project_id = p_project_id
    AND pti.status = 'legacy';

  IF v_legacy_count >= COALESCE(p_max_legacy, 5) THEN
    RAISE EXCEPTION 'LEGACY_LIMIT_REACHED';
  END IF;

  -- Ensure previous primary ID is preserved as an active legacy alias
  IF v_prev_tracking_id IS NOT NULL AND v_prev_tracking_id <> '' THEN
    INSERT INTO public.project_tracking_ids (
      project_id,
      tracking_id,
      status,
      is_primary,
      created_by
    )
    VALUES (
      p_project_id,
      v_prev_tracking_id,
      'legacy',
      false,
      p_actor_id
    )
    ON CONFLICT (tracking_id) DO UPDATE
      SET status = CASE
                     WHEN public.project_tracking_ids.status = 'revoked' THEN 'revoked'
                     ELSE 'legacy'
                   END,
          is_primary = false;
  END IF;

  -- Demote any lingering active primary row
  UPDATE public.project_tracking_ids
  SET status = 'legacy',
      is_primary = false
  WHERE project_id = p_project_id
    AND is_primary = true
    AND status = 'active';

  -- Insert new primary tracking ID (fails on collision; revoked IDs remain unique)
  INSERT INTO public.project_tracking_ids (
    project_id,
    tracking_id,
    status,
    is_primary,
    created_by
  )
  VALUES (
    p_project_id,
    p_new_tracking_id,
    'active',
    true,
    p_actor_id
  );

  -- Update projects.tracking_id to the new primary ID
  UPDATE public.projects
  SET tracking_id = p_new_tracking_id
  WHERE id = p_project_id;

  RETURN QUERY
  SELECT
    p_new_tracking_id,
    v_prev_tracking_id,
    (v_legacy_count + CASE WHEN v_prev_tracking_id IS NOT NULL AND v_prev_tracking_id <> '' THEN 1 ELSE 0 END)::integer;
END;
$$;

-- Atomic legacy tracking ID revocation RPC
CREATE OR REPLACE FUNCTION public.revoke_project_tracking_id(
  p_project_id uuid,
  p_tracking_id text,
  p_actor_id uuid
)
RETURNS TABLE (
  revoked_tracking_id text,
  revoked_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_primary_tracking_id text;
  v_status text;
  v_revoked_at timestamptz;
BEGIN
  SELECT p.tracking_id
  INTO v_primary_tracking_id
  FROM public.projects p
  WHERE p.id = p_project_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND';
  END IF;

  IF v_primary_tracking_id = p_tracking_id THEN
    RAISE EXCEPTION 'CANNOT_REVOKE_PRIMARY';
  END IF;

  SELECT pti.status
  INTO v_status
  FROM public.project_tracking_ids pti
  WHERE pti.project_id = p_project_id
    AND pti.tracking_id = p_tracking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TRACKING_ID_NOT_FOUND';
  END IF;

  IF v_status = 'revoked' THEN
    RAISE EXCEPTION 'TRACKING_ID_ALREADY_REVOKED';
  END IF;

  UPDATE public.project_tracking_ids
  SET status = 'revoked',
      is_primary = false,
      revoked_at = now(),
      revoked_by = p_actor_id
  WHERE project_id = p_project_id
    AND tracking_id = p_tracking_id
    AND status = 'legacy'
  RETURNING public.project_tracking_ids.revoked_at
  INTO v_revoked_at;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CANNOT_REVOKE_PRIMARY';
  END IF;

  RETURN QUERY
  SELECT p_tracking_id, v_revoked_at;
END;
$$;

REVOKE ALL ON FUNCTION public.regenerate_project_tracking_id(uuid, text, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.regenerate_project_tracking_id(uuid, text, uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.revoke_project_tracking_id(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_project_tracking_id(uuid, text, uuid) TO service_role;

-- Only new DNS proofs are subject to suspension. Existing proofs stay usable.
ALTER TABLE public.project_origins
  ADD COLUMN IF NOT EXISTS dns_missing_since timestamptz,
  ADD COLUMN IF NOT EXISTS dns_next_check_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS dns_enforced boolean NOT NULL DEFAULT false;
ALTER TABLE public.project_origins ALTER COLUMN dns_enforced SET DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_dns_due ON public.project_origins(dns_next_check_at, id)
  WHERE status = 'verified' AND verification_method = 'dns_txt';

-- Apply a single observation and its inbox notification atomically. Ignore stale workers.
CREATE OR REPLACE FUNCTION public.record_dns_check(p_id uuid, p_updated_at timestamptz, p_result text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  rec public.project_origins%ROWTYPE;
  missing timestamptz;
  suspend boolean := false;
  headline text;
  detail text;
  checked timestamptz := now();
BEGIN
  IF p_result IS NULL OR p_result NOT IN ('match','missing','retry') THEN
    RAISE EXCEPTION 'Invalid DNS outcome';
  END IF;
  SELECT * INTO rec FROM public.project_origins
    WHERE id = p_id AND updated_at = p_updated_at AND status = 'verified'
      AND verification_method = 'dns_txt' AND dns_next_check_at <= checked FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  missing := rec.dns_missing_since;
  IF p_result = 'match' AND missing IS NOT NULL THEN
    missing := NULL;
    headline := 'Website verification restored';
    detail := 'The DNS record matches again. Tracking is active.';
  ELSIF p_result = 'missing' THEN
    IF missing IS NULL THEN
      missing := checked;
      headline := 'Check your website DNS record';
      detail := CASE WHEN rec.dns_enforced THEN
        'Restore the TXT record within 7 days to keep tracking active.'
        ELSE 'Tracking remains active for this existing website. Please restore its TXT record.' END;
    ELSIF rec.dns_enforced AND missing <= checked - interval '168 hours' THEN
      suspend := true;
      headline := 'Website tracking paused';
      detail := 'Restore the TXT record and click Verify to resume tracking.';
    END IF;
  END IF;

  UPDATE public.project_origins SET
    dns_missing_since = CASE WHEN suspend THEN NULL ELSE missing END,
    dns_next_check_at = checked + CASE WHEN p_result = 'retry' THEN interval '1 hour' ELSE interval '24 hours' END,
    last_checked_at = checked,
    status = CASE WHEN suspend THEN 'pending' ELSE status END,
    verified_at = CASE WHEN suspend THEN NULL ELSE verified_at END
    WHERE id = rec.id;

  IF suspend THEN
    PERFORM 1 FROM public.projects WHERE id = rec.project_id FOR UPDATE;
    UPDATE public.projects SET allowed_origins = (
      SELECT string_agg(origin, ',' ORDER BY created_at) FROM public.project_origins
      WHERE project_id = rec.project_id AND status = 'verified'
    ) WHERE id = rec.project_id;
  END IF;
  IF headline IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type)
    SELECT coalesce(owner_id,user_id), headline,
      rec.origin || ' — ' || detail || ' Open Integration Snippets in ' || name || '.',
      'security'
    FROM public.projects WHERE id = rec.project_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.record_dns_check(uuid,timestamptz,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_dns_check(uuid,timestamptz,text) TO service_role;
