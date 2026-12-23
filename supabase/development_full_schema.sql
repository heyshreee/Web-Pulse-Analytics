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


-- ============================================================================
-- Phase 3: Dual-Deployment Schema, Atomic Project Creation & Promotions
-- ============================================================================
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS custom_limits jsonb;

CREATE OR REPLACE FUNCTION public.create_project_with_quota(
    p_user_id uuid,
    p_name text,
    p_tracking_id text,
    p_allowed_origins text DEFAULT NULL,
    p_description text DEFAULT NULL,
    p_enforce_quota boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_user_plan text;
    v_custom_limits jsonb;
    v_normalized_plan text := NULL;
    v_project_limit integer := NULL;
    v_existing_count integer := 0;
    v_project public.projects%ROWTYPE;
    v_origin text;
    v_host text;
BEGIN
    IF p_user_id IS NULL OR p_name IS NULL OR length(trim(p_name)) = 0 OR p_tracking_id IS NULL OR length(trim(p_tracking_id)) = 0 THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'code', 'INVALID_INPUT',
            'reason', 'User ID, project name, and tracking ID are required'
        );
    END IF;

    PERFORM pg_advisory_xact_lock(pg_catalog.hashtext('create_project:' || p_user_id::text));

    SELECT u.plan, u.custom_limits
    INTO v_user_plan, v_custom_limits
    FROM public.users u
    WHERE u.id = p_user_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'code', 'USER_NOT_FOUND',
            'reason', 'Owner account not found'
        );
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.projects p
        WHERE (p.user_id = p_user_id OR p.owner_id = p_user_id)
          AND p.name = p_name
    ) THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'code', 'DUPLICATE_PROJECT_NAME',
            'reason', 'Project with this name already exists'
        );
    END IF;

    IF p_enforce_quota THEN
        v_normalized_plan := CASE lower(COALESCE(v_user_plan, 'nano'))
            WHEN 'free' THEN 'nano'
            WHEN 'basic' THEN 'lite'
            WHEN 'business' THEN 'max'
            WHEN 'nano' THEN 'nano'
            WHEN 'lite' THEN 'lite'
            WHEN 'pro' THEN 'pro'
            WHEN 'max' THEN 'max'
            WHEN 'enterprise' THEN 'enterprise'
            ELSE 'nano'
        END;

        IF v_custom_limits IS NOT NULL AND (v_custom_limits ? 'projects') AND NULLIF(v_custom_limits->>'projects', '') IS NOT NULL THEN
            v_project_limit := (v_custom_limits->>'projects')::integer;
        ELSE
            SELECT pl.max_projects
            INTO v_project_limit
            FROM public.plans pl
            WHERE pl.id = v_normalized_plan;

            IF v_project_limit IS NULL AND v_normalized_plan <> 'enterprise' THEN
                v_project_limit := CASE v_normalized_plan
                    WHEN 'nano' THEN 1
                    WHEN 'lite' THEN 3
                    WHEN 'pro' THEN 10
                    WHEN 'max' THEN 25
                    ELSE 1
                END;
            END IF;
        END IF;

        SELECT COALESCE(COUNT(*), 0)::integer
        INTO v_existing_count
        FROM public.projects p
        WHERE p.user_id = p_user_id OR p.owner_id = p_user_id;

        IF v_project_limit IS NOT NULL AND v_existing_count >= v_project_limit THEN
            RETURN jsonb_build_object(
                'allowed', false,
                'code', 'PROJECT_LIMIT_REACHED',
                'current_count', v_existing_count,
                'limit', v_project_limit,
                'plan', v_normalized_plan,
                'reason', 'Project limit reached (' || v_existing_count || '/' || v_project_limit || ' on ' || v_normalized_plan || ' plan). Upgrade your plan to create more projects.'
            );
        END IF;
    END IF;

    INSERT INTO public.projects (
        name,
        user_id,
        owner_id,
        tracking_id,
        allowed_origins,
        description
    )
    VALUES (
        p_name,
        p_user_id,
        p_user_id,
        p_tracking_id,
        NULLIF(trim(COALESCE(p_allowed_origins, '')), ''),
        NULLIF(trim(COALESCE(p_description, '')), '')
    )
    RETURNING * INTO v_project;

    INSERT INTO public.project_members (project_id, user_id, role, status)
    VALUES (v_project.id, p_user_id, 'owner', 'active')
    ON CONFLICT (project_id, user_id) DO NOTHING;

    INSERT INTO public.counters (project_id, count)
    VALUES (v_project.id, 0);

    INSERT INTO public.project_settings (project_id)
    VALUES (v_project.id)
    ON CONFLICT (project_id) DO NOTHING;

    INSERT INTO public.project_tracking_ids (project_id, tracking_id, status, is_primary, created_by)
    VALUES (v_project.id, p_tracking_id, 'active', true, p_user_id)
    ON CONFLICT (tracking_id) DO NOTHING;

    IF p_allowed_origins IS NOT NULL AND length(trim(p_allowed_origins)) > 0 THEN
        FOR v_origin IN
            SELECT DISTINCT lower(regexp_replace(trim(item), '/+$', ''))
            FROM regexp_split_to_table(p_allowed_origins, ',') AS item
            WHERE length(trim(item)) > 0
        LOOP
            v_host := lower(split_part(regexp_replace(v_origin, '^https?://', '', 'i'), ':', 1));
            INSERT INTO public.project_origins (
                project_id,
                origin,
                hostname,
                status,
                verification_method,
                verification_token
            )
            VALUES (
                v_project.id,
                v_origin,
                v_host,
                'pending',
                'dns_txt',
                encode(extensions.gen_random_bytes(16), 'hex')
            )
            ON CONFLICT (project_id, origin) DO NOTHING;
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'allowed', true,
        'project', pg_catalog.to_jsonb(v_project),
        'plan', v_normalized_plan,
        'limit', v_project_limit
    );
END;
$$;

REVOKE ALL ON FUNCTION public.create_project_with_quota(uuid, text, text, text, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_project_with_quota(uuid, text, text, text, text, boolean)
  TO service_role;

CREATE OR REPLACE FUNCTION public.consume_monthly_event_quota_v2(
    p_user_id uuid,
    p_project_id uuid,
    p_month text,
    p_limit bigint DEFAULT NULL,
    p_event_id text DEFAULT NULL,
    p_enforce_limit boolean DEFAULT true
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
    PERFORM pg_advisory_xact_lock(pg_catalog.hashtext('quota:' || p_user_id::text || ':' || p_month));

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

    IF p_enforce_limit AND p_limit IS NOT NULL AND v_total >= p_limit THEN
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

REVOKE ALL ON FUNCTION public.consume_monthly_event_quota_v2(uuid, uuid, text, bigint, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_monthly_event_quota_v2(uuid, uuid, text, bigint, text, boolean)
  TO service_role;

CREATE OR REPLACE FUNCTION public.cleanup_expired_analytics_v2(
    p_now timestamptz DEFAULT pg_catalog.now(),
    p_enforce_plan_ceiling boolean DEFAULT true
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
            CASE
                WHEN p_enforce_plan_ceiling THEN
                    LEAST(
                        COALESCE(ps.retention_days, pl.retention_days, 7),
                        COALESCE(pl.retention_days, 7)
                    )
                ELSE
                    ps.retention_days
            END AS effective_retention_days
        FROM public.projects p
        LEFT JOIN public.users u ON p_enforce_plan_ceiling AND u.id = COALESCE(p.owner_id, p.user_id)
        LEFT JOIN public.plans pl ON p_enforce_plan_ceiling AND pl.id = COALESCE(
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
        IF v_rec.effective_retention_days IS NULL OR v_rec.effective_retention_days <= 0 THEN
            CONTINUE;
        END IF;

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

REVOKE ALL ON FUNCTION public.cleanup_expired_analytics_v2(timestamptz, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_analytics_v2(timestamptz, boolean)
  TO service_role;

CREATE TABLE IF NOT EXISTS public.coupons (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE,
    discount_type text NOT NULL CHECK (discount_type IN ('percentage', 'fixed_inr')),
    discount_value numeric NOT NULL CHECK (discount_value > 0),
    applicable_plans text[] NOT NULL DEFAULT ARRAY['lite', 'pro', 'max'],
    max_redemptions integer,
    redemption_count integer NOT NULL DEFAULT 0,
    per_user_limit integer NOT NULL DEFAULT 1,
    starts_at timestamptz,
    expires_at timestamptz,
    is_active boolean NOT NULL DEFAULT true,
    created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coupons FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Service role manages coupons" ON public.coupons;
CREATE POLICY "Service role manages coupons"
  ON public.coupons FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.admin_offers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    plan_id text NOT NULL,
    offer_type text NOT NULL CHECK (offer_type IN ('complimentary_upgrade', 'plan_discount')),
    discount_type text CHECK (discount_type IN ('percentage', 'fixed_inr')),
    discount_value numeric,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed', 'revoked', 'expired')),
    reason text,
    granted_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    expires_at timestamptz,
    redeemed_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_offers_user_status
  ON public.admin_offers(user_id, status);

ALTER TABLE public.admin_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_offers FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Service role manages admin offers" ON public.admin_offers;
CREATE POLICY "Service role manages admin offers"
  ON public.admin_offers FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.payment_orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    plan_id text NOT NULL,
    provider_order_id text NOT NULL UNIQUE,
    gross_amount numeric NOT NULL,
    discount_amount numeric NOT NULL DEFAULT 0,
    final_amount numeric NOT NULL,
    currency text NOT NULL DEFAULT 'INR',
    coupon_id uuid REFERENCES public.coupons(id) ON DELETE SET NULL,
    offer_id uuid REFERENCES public.admin_offers(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed', 'cancelled')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_user_status
  ON public.payment_orders(user_id, status);

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_orders FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Service role manages payment orders" ON public.payment_orders;
CREATE POLICY "Service role manages payment orders"
  ON public.payment_orders FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    coupon_id uuid NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
    discount_amount numeric NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon_user
  ON public.coupon_redemptions(coupon_id, user_id);

ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coupon_redemptions FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Service role manages coupon redemptions" ON public.coupon_redemptions;
CREATE POLICY "Service role manages coupon redemptions"
  ON public.coupon_redemptions FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS gross_amount numeric,
  ADD COLUMN IF NOT EXISTS discount_amount numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coupon_id uuid REFERENCES public.coupons(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS offer_id uuid REFERENCES public.admin_offers(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.apply_captured_payment_v2(
    p_user uuid,
    p_plan text,
    p_amount numeric,
    p_gross_amount numeric,
    p_discount_amount numeric,
    p_payment text,
    p_order text,
    p_coupon_id uuid DEFAULT NULL,
    p_offer_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_payment_id uuid;
BEGIN
    INSERT INTO public.payments (
        user_id, amount, gross_amount, discount_amount, currency, status, method,
        plan_id, provider_payment_id, provider_order_id, coupon_id, offer_id, metadata
    )
    VALUES (
        p_user, p_amount, COALESCE(p_gross_amount, p_amount), COALESCE(p_discount_amount, 0),
        'INR', 'paid', 'razorpay', p_plan, p_payment, p_order, p_coupon_id, p_offer_id,
        jsonb_build_object('plan', p_plan, 'order_id', p_order)
    )
    ON CONFLICT (provider_payment_id) DO NOTHING
    RETURNING id INTO v_payment_id;

    IF NOT FOUND THEN
        IF EXISTS (
            SELECT 1 FROM public.payments
            WHERE provider_payment_id = p_payment
              AND user_id = p_user AND plan_id = p_plan AND amount = p_amount
              AND currency = 'INR' AND provider_order_id = p_order AND status = 'paid'
        ) THEN
            RETURN false;
        END IF;
        RAISE EXCEPTION 'Payment conflict';
    END IF;

    UPDATE public.users SET plan = p_plan WHERE id = p_user;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing customer'; END IF;

    UPDATE public.payment_orders
    SET status = 'paid', updated_at = pg_catalog.now()
    WHERE provider_order_id = p_order;

    IF p_coupon_id IS NOT NULL THEN
        INSERT INTO public.coupon_redemptions (coupon_id, user_id, payment_id, discount_amount)
        VALUES (p_coupon_id, p_user, v_payment_id, COALESCE(p_discount_amount, 0));

        UPDATE public.coupons
        SET redemption_count = redemption_count + 1, updated_at = pg_catalog.now()
        WHERE id = p_coupon_id;
    END IF;

    IF p_offer_id IS NOT NULL THEN
        UPDATE public.admin_offers
        SET status = 'redeemed', redeemed_at = pg_catalog.now()
        WHERE id = p_offer_id AND user_id = p_user AND status = 'active';
    END IF;

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_captured_payment_v2(uuid, text, numeric, numeric, numeric, text, text, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_captured_payment_v2(uuid, text, numeric, numeric, numeric, text, text, uuid, uuid)
  TO service_role;

-- Phase 3.5 integrity
-- Keep commercial authority and project creation behind the server boundary.
REVOKE INSERT, UPDATE ON public.users, public.projects FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA extensions TO service_role;
REVOKE ALL ON FUNCTION public.increment_project_counter(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_project_counter(uuid) TO service_role;

-- Numeric overrides share the server's nonnegative integer contract.
CREATE OR REPLACE FUNCTION public.entitlement_limit(overrides jsonb, key_name text, fallback integer)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN jsonb_typeof(overrides -> key_name) = 'number' THEN
    CASE WHEN (overrides ->> key_name)::numeric BETWEEN
        (CASE WHEN key_name = 'retention_days' THEN 1 ELSE 0 END) AND 2147483647
      AND trunc((overrides ->> key_name)::numeric) = (overrides ->> key_name)::numeric
      THEN (overrides ->> key_name)::numeric::integer ELSE fallback END
    ELSE fallback END;
$$;
REVOKE ALL ON FUNCTION public.entitlement_limit(jsonb,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entitlement_limit(jsonb,text,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.create_project_with_quota(
    p_user_id uuid,
    p_name text,
    p_tracking_id text,
    p_allowed_origins text DEFAULT NULL,
    p_description text DEFAULT NULL,
    p_enforce_quota boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_user_plan text;
    v_custom_limits jsonb;
    v_normalized_plan text := NULL;
    v_project_limit integer := NULL;
    v_existing_count integer := 0;
    v_project public.projects%ROWTYPE;
    v_origin text;
    v_host text;
BEGIN
    IF p_user_id IS NULL OR p_name IS NULL OR length(trim(p_name)) = 0 OR p_tracking_id IS NULL OR length(trim(p_tracking_id)) = 0 THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'code', 'INVALID_INPUT',
            'reason', 'User ID, project name, and tracking ID are required'
        );
    END IF;

    -- Serialize concurrent project creation attempts for the same owner
    PERFORM pg_advisory_xact_lock(pg_catalog.hashtext('create_project:' || p_user_id::text));

    SELECT u.plan, u.custom_limits
    INTO v_user_plan, v_custom_limits
    FROM public.users u
    WHERE u.id = p_user_id FOR SHARE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'code', 'USER_NOT_FOUND',
            'reason', 'Owner account not found'
        );
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.projects p
        WHERE (p.user_id = p_user_id OR p.owner_id = p_user_id)
          AND p.name = p_name
    ) THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'code', 'DUPLICATE_PROJECT_NAME',
            'reason', 'Project with this name already exists'
        );
    END IF;

    -- Cloud always enforces the limit, even for legacy callers passing false.
    DECLARE v_origin_limit integer;
    BEGIN
        v_normalized_plan := CASE lower(COALESCE(v_user_plan, 'nano'))
            WHEN 'free' THEN 'nano'
            WHEN 'basic' THEN 'lite'
            WHEN 'business' THEN 'max'
            WHEN 'nano' THEN 'nano'
            WHEN 'lite' THEN 'lite'
            WHEN 'pro' THEN 'pro'
            WHEN 'max' THEN 'max'
            WHEN 'enterprise' THEN 'enterprise'
            ELSE 'nano'
        END;

        SELECT public.entitlement_limit(v_custom_limits, 'projects',
                 CASE WHEN v_normalized_plan = 'enterprise' THEN 500 ELSE pl.max_projects END),
               public.entitlement_limit(v_custom_limits, 'origins_per_project', pl.allowed_origins_limit)
        INTO v_project_limit, v_origin_limit
        FROM public.plans pl WHERE pl.id = v_normalized_plan;
        IF v_project_limit IS NULL OR v_origin_limit IS NULL THEN
            RAISE EXCEPTION 'Missing plan configuration';
        END IF;
        IF cardinality(string_to_array(coalesce(p_allowed_origins,''), ',')) > v_origin_limit THEN
            RETURN jsonb_build_object('allowed', false, 'code', 'ORIGIN_LIMIT_REACHED');
        END IF;

        SELECT COALESCE(COUNT(*), 0)::integer
        INTO v_existing_count
        FROM public.projects p
        WHERE p.user_id = p_user_id OR p.owner_id = p_user_id;

        IF v_project_limit IS NOT NULL AND v_existing_count >= v_project_limit THEN
            RETURN jsonb_build_object(
                'allowed', false,
                'code', 'PROJECT_LIMIT_REACHED',
                'current_count', v_existing_count,
                'limit', v_project_limit,
                'plan', v_normalized_plan,
                'reason', 'Project limit reached (' || v_existing_count || '/' || v_project_limit || ' on ' || v_normalized_plan || ' plan). Upgrade your plan to create more projects.'
            );
        END IF;
    END;

    INSERT INTO public.projects (
        name,
        user_id,
        owner_id,
        tracking_id,
        allowed_origins,
        description
    )
    VALUES (
        p_name,
        p_user_id,
        p_user_id,
        p_tracking_id,
        NULLIF(trim(COALESCE(p_allowed_origins, '')), ''),
        NULLIF(trim(COALESCE(p_description, '')), '')
    )
    RETURNING * INTO v_project;

    INSERT INTO public.project_members (project_id, user_id, role, status)
    VALUES (v_project.id, p_user_id, 'owner', 'active')
    ON CONFLICT (project_id, user_id) DO NOTHING;

    INSERT INTO public.counters (project_id, count)
    VALUES (v_project.id, 0);

    INSERT INTO public.project_settings (project_id)
    VALUES (v_project.id)
    ON CONFLICT (project_id) DO NOTHING;

    INSERT INTO public.project_tracking_ids (project_id, tracking_id, status, is_primary, created_by)
    VALUES (v_project.id, p_tracking_id, 'active', true, p_user_id);

    IF p_allowed_origins IS NOT NULL AND length(trim(p_allowed_origins)) > 0 THEN
        FOR v_origin IN
            SELECT DISTINCT lower(regexp_replace(trim(item), '/+$', ''))
            FROM regexp_split_to_table(p_allowed_origins, ',') AS item
            WHERE length(trim(item)) > 0
        LOOP
            v_host := lower(split_part(regexp_replace(v_origin, '^https?://', '', 'i'), ':', 1));
            INSERT INTO public.project_origins (
                project_id,
                origin,
                hostname,
                status,
                verification_method,
                verification_token
            )
            VALUES (
                v_project.id,
                v_origin,
                v_host,
                'pending',
                'dns_txt',
                encode(extensions.gen_random_bytes(16), 'hex')
            )
            ON CONFLICT (project_id, origin) DO NOTHING;
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'allowed', true,
        'project', pg_catalog.to_jsonb(v_project),
        'plan', v_normalized_plan,
        'limit', v_project_limit
    );
END;
$$;

REVOKE ALL ON FUNCTION public.create_project_with_quota(uuid, text, text, text, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_project_with_quota(uuid, text, text, text, text, boolean)
  TO service_role;

CREATE OR REPLACE FUNCTION public.consume_monthly_event_quota_v2(
    p_user_id uuid,
    p_project_id uuid,
    p_month text,
    p_limit bigint DEFAULT NULL,
    p_event_id text DEFAULT NULL,
    p_enforce_limit boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_total bigint := 0;
    v_new_total bigint := 0;
BEGIN
    PERFORM pg_advisory_xact_lock(pg_catalog.hashtext('quota:' || p_user_id::text || ':' || p_month));

    IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id
        AND coalesce(owner_id,user_id) = p_user_id) THEN
        RAISE EXCEPTION 'Project owner mismatch';
    END IF;
    SELECT coalesce(sum(u.views), 0) INTO v_total
    FROM public.usages u JOIN public.projects p ON p.id = u.project_id
    WHERE coalesce(p.owner_id,p.user_id) = p_user_id AND u.month = p_month;

    -- A rejected event must remain retryable, including after a limit increase.
    IF nullif(trim(p_event_id), '') IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM public.ingested_events
                   WHERE project_id = p_project_id AND event_id = trim(p_event_id)) THEN
            RETURN jsonb_build_object('allowed', true, 'duplicate', true, 'current_total', v_total, 'limit', p_limit);
        END IF;
    END IF;
    -- The service may request a stricter ceiling, never a higher one.
    SELECT least(p_limit, public.entitlement_limit(u.custom_limits, 'monthly_events', pl.monthly_events::integer))
    INTO p_limit FROM public.users u JOIN public.plans pl ON pl.id = CASE lower(u.plan)
        WHEN 'free' THEN 'nano' WHEN 'basic' THEN 'lite' WHEN 'business' THEN 'max' ELSE lower(u.plan) END
    WHERE u.id = p_user_id;
    IF p_limit IS NULL OR p_limit < 0 THEN RAISE EXCEPTION 'Missing event limit'; END IF;
    IF v_total >= p_limit THEN
        RETURN jsonb_build_object('allowed',false,'duplicate',false,'current_total',v_total,'limit',p_limit);
    END IF;
    IF nullif(trim(p_event_id), '') IS NOT NULL THEN
        INSERT INTO public.ingested_events(project_id,event_id,month)
        VALUES (p_project_id, trim(p_event_id), p_month);
    END IF;

    INSERT INTO public.usages (project_id, month, views, updated_at, user_id, count, period)
    VALUES (p_project_id, p_month, 1, pg_catalog.now(), p_user_id, 1, p_month)
    ON CONFLICT (project_id, month) WHERE project_id IS NOT NULL AND month IS NOT NULL
    DO UPDATE SET
        views = public.usages.views + 1,
        count = public.usages.views + 1,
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

REVOKE ALL ON FUNCTION public.consume_monthly_event_quota_v2(uuid, uuid, text, bigint, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_monthly_event_quota_v2(uuid, uuid, text, bigint, text, boolean)
  TO service_role;

CREATE OR REPLACE FUNCTION public.cleanup_expired_analytics_v2(
    p_now timestamptz DEFAULT pg_catalog.now(),
    p_enforce_plan_ceiling boolean DEFAULT true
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
        SELECT p.id AS project_id, least(ps.retention_days,
          public.entitlement_limit(u.custom_limits, 'retention_days', pl.retention_days)) AS effective_retention_days
        FROM public.projects p
        JOIN public.users u ON u.id = coalesce(p.owner_id,p.user_id)
        JOIN public.plans pl ON pl.id = CASE lower(u.plan)
            WHEN 'free' THEN 'nano' WHEN 'basic' THEN 'lite' WHEN 'business' THEN 'max' ELSE lower(u.plan) END
        LEFT JOIN public.project_settings ps ON ps.project_id = p.id
        WHERE pl.retention_days > 0
    LOOP
        IF v_rec.effective_retention_days IS NULL OR v_rec.effective_retention_days <= 0 THEN
            CONTINUE;
        END IF;

        v_cutoff := p_now - interval '24 hours' * v_rec.effective_retention_days;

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

REVOKE ALL ON FUNCTION public.cleanup_expired_analytics_v2(timestamptz, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_analytics_v2(timestamptz, boolean)
  TO service_role;

-- Orders are server-issued quotes in INR. Only their lifecycle may change.
CREATE UNIQUE INDEX IF NOT EXISTS one_settlement_per_order
  ON public.payments(provider_order_id) WHERE status = 'paid' AND provider_order_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.guard_payment_order()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM
       (to_jsonb(OLD) - 'status' - 'updated_at')
       OR (OLD.status <> 'created' AND OLD.status <> NEW.status) THEN
        RAISE EXCEPTION 'Immutable payment order';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_payment_order() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS immutable_payment_order ON public.payment_orders;
CREATE TRIGGER immutable_payment_order BEFORE UPDATE ON public.payment_orders
FOR EACH ROW EXECUTE FUNCTION public.guard_payment_order();

-- Remove the unchecked overload. Capture evidence must be supplied by a trusted
-- server after provider verification. This function is not wired to checkout.
DROP FUNCTION IF EXISTS public.apply_captured_payment_v2(uuid,text,numeric,numeric,numeric,text,text,uuid,uuid);
CREATE OR REPLACE FUNCTION public.apply_captured_payment_v2(
    p_user uuid, p_plan text, p_amount numeric, p_gross_amount numeric,
    p_discount_amount numeric, p_payment text, p_order text,
    p_currency text, p_status text, p_coupon_id uuid DEFAULT NULL, p_offer_id uuid DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    ord public.payment_orders%ROWTYPE;
    coupon public.coupons%ROWTYPE;
    offer public.admin_offers%ROWTYPE;
    discount_kind text;
    discount_value numeric;
    expected_discount numeric := 0;
    payment_id uuid;
BEGIN
    SELECT * INTO ord FROM public.payment_orders WHERE provider_order_id = p_order FOR UPDATE;
    IF NOT FOUND OR ord.user_id IS DISTINCT FROM p_user OR ord.plan_id IS DISTINCT FROM p_plan
       OR ord.final_amount IS DISTINCT FROM p_amount OR ord.gross_amount IS DISTINCT FROM p_gross_amount
       OR ord.discount_amount IS DISTINCT FROM p_discount_amount OR ord.currency IS DISTINCT FROM p_currency
       OR ord.coupon_id IS DISTINCT FROM p_coupon_id OR ord.offer_id IS DISTINCT FROM p_offer_id
       OR p_currency <> 'INR' OR p_status IS DISTINCT FROM 'captured'
       OR nullif(trim(p_payment),'') IS NULL OR nullif(trim(p_order),'') IS NULL
       OR p_plan NOT IN ('lite','pro','max') OR p_amount <= 0 OR p_discount_amount < 0
       OR p_amount + p_discount_amount <> p_gross_amount OR p_amount <> round(p_amount,2)
       OR (p_coupon_id IS NOT NULL AND p_offer_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Order mismatch';
    END IF;
    IF ord.status = 'paid' AND EXISTS (
        SELECT 1 FROM public.payments WHERE provider_payment_id = p_payment AND provider_order_id = p_order
        AND user_id = p_user AND plan_id = p_plan AND amount = p_amount AND status = 'paid'
        AND currency = p_currency AND gross_amount = p_gross_amount AND discount_amount = p_discount_amount
        AND coupon_id IS NOT DISTINCT FROM p_coupon_id AND offer_id IS NOT DISTINCT FROM p_offer_id
    ) THEN RETURN false; END IF;
    IF ord.status <> 'created' OR NOT EXISTS (
        SELECT 1 FROM public.plans WHERE id = p_plan AND price_inr = p_gross_amount
    ) THEN RAISE EXCEPTION 'Order not payable'; END IF;

    IF p_coupon_id IS NOT NULL THEN
        SELECT * INTO coupon FROM public.coupons WHERE id = p_coupon_id FOR UPDATE;
        IF NOT FOUND OR NOT coupon.is_active OR (p_plan = ANY(coupon.applicable_plans)) IS NOT TRUE
           OR coupon.starts_at > now() OR coupon.expires_at <= now()
           OR coupon.redemption_count >= coupon.max_redemptions
           OR (SELECT count(*) FROM public.coupon_redemptions WHERE coupon_id = p_coupon_id) >= coupon.max_redemptions
           OR (SELECT count(*) FROM public.coupon_redemptions
               WHERE coupon_id = p_coupon_id AND user_id = p_user) >= coupon.per_user_limit THEN
            RAISE EXCEPTION 'Coupon unavailable';
        END IF;
        discount_kind := coupon.discount_type;
        discount_value := coupon.discount_value;
    ELSIF p_offer_id IS NOT NULL THEN
        SELECT * INTO offer FROM public.admin_offers WHERE id = p_offer_id FOR UPDATE;
        IF NOT FOUND OR offer.user_id <> p_user OR offer.plan_id <> p_plan
           OR offer.offer_type <> 'plan_discount' OR offer.status <> 'active'
           OR offer.expires_at <= now() OR offer.revoked_at IS NOT NULL OR offer.redeemed_at IS NOT NULL
           OR offer.discount_type IS NULL OR offer.discount_value IS NULL OR offer.discount_value <= 0 THEN
            RAISE EXCEPTION 'Offer unavailable';
        END IF;
        discount_kind := offer.discount_type;
        discount_value := offer.discount_value;
    END IF;
    IF discount_kind IS NOT NULL THEN
        expected_discount := round(CASE WHEN discount_kind = 'percentage'
            THEN p_gross_amount * discount_value / 100 ELSE discount_value END, 2);
        IF expected_discount <= 0 THEN RAISE EXCEPTION 'Invalid promotion'; END IF;
    END IF;
    IF expected_discount <> p_discount_amount THEN RAISE EXCEPTION 'Discount mismatch'; END IF;

    INSERT INTO public.payments(user_id, amount, gross_amount, discount_amount, currency, status,
        method, plan_id, provider_payment_id, provider_order_id, coupon_id, offer_id, metadata)
    VALUES (p_user, p_amount, p_gross_amount, p_discount_amount, p_currency, 'paid',
        'razorpay', p_plan, p_payment, p_order, p_coupon_id, p_offer_id,
        jsonb_build_object('plan', p_plan, 'order_id', p_order)) RETURNING id INTO payment_id;
    IF p_coupon_id IS NOT NULL THEN
        INSERT INTO public.coupon_redemptions(coupon_id,user_id,payment_id,discount_amount)
        VALUES (p_coupon_id,p_user,payment_id,p_discount_amount);
        UPDATE public.coupons SET redemption_count = redemption_count + 1, updated_at = now() WHERE id = p_coupon_id;
    ELSIF p_offer_id IS NOT NULL THEN
        UPDATE public.admin_offers SET status = 'redeemed', redeemed_at = now() WHERE id = p_offer_id;
    END IF;
    UPDATE public.users SET plan = p_plan WHERE id = p_user;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing customer'; END IF;
    UPDATE public.payment_orders SET status = 'paid', updated_at = now() WHERE id = ord.id;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_captured_payment_v2(uuid,text,numeric,numeric,numeric,text,text,text,text,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_captured_payment_v2(uuid,text,numeric,numeric,numeric,text,text,text,text,uuid,uuid)
  TO service_role;

-- Record the dedup key, quota, raw hit and aggregates in one transaction.
CREATE OR REPLACE FUNCTION public.record_analytics_hit(
    p_user_id uuid, p_project_id uuid, p_month text, p_limit bigint,
    p_event_id text, p_enforce_limit boolean, p_hit jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    result jsonb;
    v public.visitors%ROWTYPE;
    sess public.sessions%ROWTYPE;
    views_delta integer := CASE WHEN p_hit->>'type' = 'pageview' THEN 1 ELSE 0 END;
    new_session boolean;
BEGIN
    result := public.consume_monthly_event_quota_v2(
        p_user_id, p_project_id, p_month, p_limit, p_event_id, p_enforce_limit);
    IF NOT (result->>'allowed')::boolean OR (result->>'duplicate')::boolean THEN
        RETURN result;
    END IF;
    IF p_hit->>'type' IS NULL OR p_hit->>'type' NOT IN ('pageview','event')
       OR nullif(p_hit->'visitor'->>'session_id','') IS NULL THEN
        RAISE EXCEPTION 'Invalid analytics hit';
    END IF;

    v := jsonb_populate_record(NULL::public.visitors, p_hit->'visitor');
    INSERT INTO public.visitors AS current_visitor (
        project_id,user_id,session_id,visitor_hash,ip_address,user_agent,country,country_name,
        country_code,region,city,device_type,browser,browser_version,os,operating_system,
        operating_system_version,language,page_url,referrer,last_seen,last_seen_at,is_active
    ) VALUES (
        p_project_id,p_user_id,v.session_id,v.visitor_hash,v.ip_address,v.user_agent,v.country,v.country_name,
        v.country_code,v.region,v.city,v.device_type,v.browser,v.browser_version,v.os,v.operating_system,
        v.operating_system_version,v.language,v.page_url,v.referrer,now(),now(),true
    ) ON CONFLICT (session_id) DO UPDATE SET
        last_seen=now(), last_seen_at=now(), is_active=true, ip_address=excluded.ip_address,
        page_url=excluded.page_url, referrer=excluded.referrer, user_agent=excluded.user_agent,
        country=excluded.country, country_name=excluded.country_name, country_code=excluded.country_code,
        city=excluded.city, region=excluded.region, device_type=excluded.device_type,
        browser=excluded.browser, browser_version=excluded.browser_version, os=excluded.os,
        operating_system=excluded.operating_system, operating_system_version=excluded.operating_system_version,
        language=excluded.language, visitor_hash=excluded.visitor_hash
    WHERE current_visitor.project_id=p_project_id RETURNING * INTO v;
    IF NOT FOUND THEN RAISE EXCEPTION 'Session scope mismatch'; END IF;

    INSERT INTO public.sessions AS s (
        project_id,visitor_id,session_id,ended_at,page_views,event_count,entry_page,exit_page,
        referrer,utm_source,utm_medium,utm_campaign,device_type,browser,operating_system,country_code
    ) VALUES (
        p_project_id,v.id,v.session_id,now(),views_delta,1-views_delta,p_hit->>'path',p_hit->>'path',
        v.referrer,p_hit->>'utmSource',p_hit->>'utmMedium',p_hit->>'utmCampaign',
        v.device_type,v.browser,v.operating_system,v.country_code
    ) ON CONFLICT (project_id,session_id) DO UPDATE SET
        last_activity_at=now(), ended_at=now(), exit_page=excluded.exit_page,
        duration_seconds=greatest(0,floor(extract(epoch FROM now()-s.started_at)))::integer,
        page_views=s.page_views+views_delta, event_count=s.event_count+1-views_delta
    RETURNING * INTO sess;
    new_session := sess.page_views + sess.event_count = 1;

    IF views_delta = 1 THEN
        INSERT INTO public.page_views(visitor_id,user_id,project_id,session_id,path,url,page_url,title,referrer)
        VALUES (v.id,p_user_id,p_project_id,sess.id,p_hit->>'path',v.page_url,v.page_url,p_hit->>'title',v.referrer);
    ELSE
        INSERT INTO public.events(project_id,visitor_id,session_id,event_name,event_category,page_path,properties)
        VALUES (p_project_id,v.id,sess.id,p_hit->>'eventName',p_hit->>'eventCategory',p_hit->>'path',p_hit->'properties');
    END IF;
    INSERT INTO public.analytics_daily AS d(project_id,date,visitors,sessions,page_views,events)
    VALUES (p_project_id,(now() AT TIME ZONE 'UTC')::date,new_session::integer,new_session::integer,views_delta,1-views_delta)
    ON CONFLICT (project_id,date) DO UPDATE SET
        page_views=d.page_views+views_delta,events=d.events+1-views_delta,
        visitors=d.visitors+excluded.visitors,sessions=d.sessions+excluded.sessions;
    INSERT INTO public.counters AS c(project_id,key,count) VALUES (p_project_id,'visits',1)
    ON CONFLICT (project_id,key) DO UPDATE SET count=c.count+1,updated_at=now();
    RETURN result || jsonb_build_object('visitor',to_jsonb(v)-'ip_address','new_session',new_session);
END;
$$;
REVOKE ALL ON FUNCTION public.record_analytics_hit(uuid,uuid,text,bigint,text,boolean,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_analytics_hit(uuid,uuid,text,bigint,text,boolean,jsonb) TO service_role;

-- Phase 4. An unbound intent cannot be settled. Bind the provider ID exactly once.
ALTER TABLE public.payment_orders ALTER COLUMN provider_order_id DROP NOT NULL;
CREATE OR REPLACE FUNCTION public.guard_payment_order()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF OLD.provider_order_id IS NULL AND OLD.status = 'created' AND NEW.status = 'created'
       AND NEW.provider_order_id ~ '^order_[a-zA-Z0-9]+$'
       AND (to_jsonb(NEW) - 'provider_order_id' - 'updated_at') =
           (to_jsonb(OLD) - 'provider_order_id' - 'updated_at') THEN
        RETURN NEW;
    END IF;
    IF (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM
       (to_jsonb(OLD) - 'status' - 'updated_at')
       OR (OLD.status <> 'created' AND OLD.status <> NEW.status)
       OR (OLD.provider_order_id IS NULL AND NEW.status = 'paid') THEN
        RAISE EXCEPTION 'Immutable payment order';
    END IF;
    RETURN NEW;
END;
$$;

-- Preview and creation share numeric rounding and the database clock.
-- Only apply_captured_payment_v2 consumes a promotion.
CREATE OR REPLACE FUNCTION public.quote_checkout(
    p_user uuid, p_plan text, p_code text, p_offer uuid, p_create boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    gross numeric;
    discount numeric := 0;
    coupon public.coupons%ROWTYPE;
    offer public.admin_offers%ROWTYPE;
    kind text;
    val numeric;
    intent uuid;
BEGIN
    SELECT price_inr INTO gross FROM public.plans WHERE id=p_plan AND id IN ('lite','pro','max');
    IF gross IS NULL OR gross <= 0 OR gross <> round(gross,2) OR p_user IS NULL
       OR (p_code IS NOT NULL AND p_offer IS NOT NULL) THEN
        RAISE EXCEPTION 'INVALID_CHECKOUT';
    END IF;
    IF p_code IS NOT NULL THEN
        SELECT * INTO coupon FROM public.coupons WHERE code=p_code;
        IF NOT FOUND OR NOT coupon.is_active OR coupon.starts_at > now() OR coupon.expires_at <= now()
           OR coupon.redemption_count >= coupon.max_redemptions
           OR (SELECT count(*) FROM public.coupon_redemptions WHERE coupon_id=coupon.id) >= coupon.max_redemptions
           OR (SELECT count(*) FROM public.coupon_redemptions WHERE coupon_id=coupon.id AND user_id=p_user) >= coupon.per_user_limit THEN
            RAISE EXCEPTION 'INVALID_COUPON';
        END IF;
        IF (p_plan = ANY(coupon.applicable_plans)) IS NOT TRUE THEN
            RAISE EXCEPTION 'COUPON_NOT_APPLICABLE';
        END IF;
        kind := coupon.discount_type;
        val := coupon.discount_value;
    ELSIF p_offer IS NOT NULL THEN
        SELECT * INTO offer FROM public.admin_offers WHERE id=p_offer AND user_id=p_user AND plan_id=p_plan;
        IF NOT FOUND OR offer.offer_type <> 'plan_discount' OR offer.status <> 'active'
           OR offer.revoked_at IS NOT NULL OR offer.redeemed_at IS NOT NULL OR offer.expires_at <= now()
           OR offer.discount_type IS NULL OR offer.discount_value IS NULL THEN
            RAISE EXCEPTION 'INVALID_OFFER';
        END IF;
        kind := offer.discount_type;
        val := offer.discount_value;
    END IF;
    IF kind IS NOT NULL THEN
        discount := round(CASE WHEN kind='percentage' THEN gross * val / 100 ELSE val END,2);
        IF discount <= 0 OR gross - discount < 1 OR discount >= gross THEN
            RAISE EXCEPTION 'INVALID_DISCOUNT';
        END IF;
    END IF;
    IF p_create THEN
        INSERT INTO public.payment_orders(user_id,plan_id,gross_amount,discount_amount,final_amount,coupon_id,offer_id)
        VALUES (p_user,p_plan,gross,discount,gross-discount,coupon.id,offer.id) RETURNING id INTO intent;
    END IF;
    RETURN jsonb_build_object('intentId',intent,'grossAmount',gross,'discountAmount',discount,
                              'finalAmount',gross-discount,'currency','INR','planId',p_plan);
END;
$$;
REVOKE ALL ON FUNCTION public.quote_checkout(uuid,text,text,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quote_checkout(uuid,text,text,uuid,boolean) TO service_role;

-- Cloud checkout. Only created intents occupy capacity. Failed, cancelled,
-- expired and paid intents stop counting without a cleanup job.
ALTER TABLE public.payment_orders ADD COLUMN reserved_until timestamptz;
CREATE INDEX payment_coupon_holds ON public.payment_orders(coupon_id,reserved_until,user_id)
    WHERE status='created' AND coupon_id IS NOT NULL;
CREATE INDEX payment_offer_holds ON public.payment_orders(offer_id,reserved_until)
    WHERE status='created' AND offer_id IS NOT NULL;

-- Call after locking the coupon, including when a late capture needs to
-- reacquire capacity. Exclude only the intent being converted into a sale.
CREATE FUNCTION public.coupon_has_capacity(p_coupon uuid,p_user uuid,p_ignore uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path = '' AS $$
    SELECT (c.max_redemptions IS NULL OR
            greatest(c.redemption_count,used.total) + held.total < c.max_redemptions)
        AND used.personal + held.personal < c.per_user_limit
    FROM public.coupons c
    CROSS JOIN (SELECT count(*) total, count(*) FILTER (WHERE user_id=p_user) personal
                FROM public.coupon_redemptions WHERE coupon_id=p_coupon) used
    CROSS JOIN (SELECT count(*) total, count(*) FILTER (WHERE user_id=p_user) personal
                FROM public.payment_orders WHERE coupon_id=p_coupon AND status='created'
                AND reserved_until > clock_timestamp() AND id IS DISTINCT FROM p_ignore) held
    WHERE c.id=p_coupon;
$$;
REVOKE ALL ON FUNCTION public.coupon_has_capacity(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.coupon_has_capacity(uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.quote_checkout(
    p_user uuid, p_plan text, p_code text, p_offer uuid, p_create boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    gross numeric;
    discount numeric := 0;
    coupon public.coupons%ROWTYPE;
    offer public.admin_offers%ROWTYPE;
    kind text;
    val numeric;
    intent uuid;
    deadline timestamptz;
BEGIN
    SELECT price_inr INTO gross FROM public.plans WHERE id=p_plan AND id IN ('lite','pro','max');
    IF gross IS NULL OR gross <= 0 OR gross <> round(gross,2) OR p_user IS NULL
       OR (p_code IS NOT NULL AND p_offer IS NOT NULL) THEN
        RAISE EXCEPTION 'INVALID_CHECKOUT';
    END IF;
    IF p_code IS NOT NULL THEN
        SELECT * INTO coupon FROM public.coupons WHERE code=p_code FOR UPDATE;
        IF NOT FOUND OR NOT coupon.is_active OR coupon.starts_at > clock_timestamp() OR coupon.expires_at <= clock_timestamp()
           OR NOT public.coupon_has_capacity(coupon.id,p_user,NULL) THEN
            RAISE EXCEPTION 'INVALID_COUPON';
        END IF;
        IF (p_plan = ANY(coupon.applicable_plans)) IS NOT TRUE THEN
            RAISE EXCEPTION 'COUPON_NOT_APPLICABLE';
        END IF;
        kind := coupon.discount_type;
        val := coupon.discount_value;
    ELSIF p_offer IS NOT NULL THEN
        SELECT * INTO offer FROM public.admin_offers WHERE id=p_offer AND user_id=p_user AND plan_id=p_plan FOR UPDATE;
        IF NOT FOUND OR offer.offer_type <> 'plan_discount' OR offer.status <> 'active'
           OR offer.revoked_at IS NOT NULL OR offer.redeemed_at IS NOT NULL OR offer.expires_at <= clock_timestamp()
           OR EXISTS (SELECT 1 FROM public.payment_orders WHERE offer_id=offer.id AND status='created'
                      AND reserved_until > clock_timestamp())
           OR offer.discount_type IS NULL OR offer.discount_value IS NULL THEN
            RAISE EXCEPTION 'INVALID_OFFER';
        END IF;
        kind := offer.discount_type;
        val := offer.discount_value;
    END IF;
    IF kind IS NOT NULL THEN
        discount := round(CASE WHEN kind='percentage' THEN gross * val / 100 ELSE val END,2);
        IF discount <= 0 OR gross - discount < 1 OR discount >= gross THEN
            RAISE EXCEPTION 'INVALID_DISCOUNT';
        END IF;
    END IF;
    IF p_create THEN
        IF kind IS NOT NULL THEN
            deadline := least(clock_timestamp()+interval '15 minutes',coupon.expires_at,offer.expires_at);
        END IF;
        INSERT INTO public.payment_orders(user_id,plan_id,gross_amount,discount_amount,final_amount,coupon_id,offer_id,reserved_until)
        VALUES (p_user,p_plan,gross,discount,gross-discount,coupon.id,offer.id,deadline) RETURNING id INTO intent;
    END IF;
    RETURN (CASE WHEN deadline IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reservedUntil',deadline) END)
        || jsonb_build_object('intentId',intent,'grossAmount',gross,'discountAmount',discount,
                              'finalAmount',gross-discount,'currency','INR','planId',p_plan);
END;
$$;
REVOKE ALL ON FUNCTION public.quote_checkout(uuid,text,text,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quote_checkout(uuid,text,text,uuid,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.apply_captured_payment_v2(
    p_user uuid, p_plan text, p_amount numeric, p_gross_amount numeric,
    p_discount_amount numeric, p_payment text, p_order text,
    p_currency text, p_status text, p_coupon_id uuid DEFAULT NULL, p_offer_id uuid DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    ord public.payment_orders%ROWTYPE;
    coupon public.coupons%ROWTYPE;
    offer public.admin_offers%ROWTYPE;
    discount_kind text;
    discount_value numeric;
    expected_discount numeric := 0;
    payment_id uuid;
BEGIN
    SELECT * INTO ord FROM public.payment_orders WHERE provider_order_id = p_order FOR UPDATE;
    IF NOT FOUND OR ord.user_id IS DISTINCT FROM p_user OR ord.plan_id IS DISTINCT FROM p_plan
       OR ord.final_amount IS DISTINCT FROM p_amount OR ord.gross_amount IS DISTINCT FROM p_gross_amount
       OR ord.discount_amount IS DISTINCT FROM p_discount_amount OR ord.currency IS DISTINCT FROM p_currency
       OR ord.coupon_id IS DISTINCT FROM p_coupon_id OR ord.offer_id IS DISTINCT FROM p_offer_id
       OR p_currency <> 'INR' OR p_status IS DISTINCT FROM 'captured'
       OR nullif(trim(p_payment),'') IS NULL OR nullif(trim(p_order),'') IS NULL
       OR p_plan NOT IN ('lite','pro','max') OR p_amount <= 0 OR p_discount_amount < 0
       OR p_amount + p_discount_amount <> p_gross_amount OR p_amount <> round(p_amount,2)
       OR (p_coupon_id IS NOT NULL AND p_offer_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Order mismatch';
    END IF;
    IF ord.status = 'paid' AND EXISTS (
        SELECT 1 FROM public.payments WHERE provider_payment_id = p_payment AND provider_order_id = p_order
        AND user_id = p_user AND plan_id = p_plan AND amount = p_amount AND status = 'paid'
        AND currency = p_currency AND gross_amount = p_gross_amount AND discount_amount = p_discount_amount
        AND coupon_id IS NOT DISTINCT FROM p_coupon_id AND offer_id IS NOT DISTINCT FROM p_offer_id
    ) THEN RETURN false; END IF;
    IF ord.status <> 'created' OR NOT EXISTS (
        SELECT 1 FROM public.plans WHERE id = p_plan AND price_inr = p_gross_amount
    ) THEN RAISE EXCEPTION 'Order not payable'; END IF;

    IF p_coupon_id IS NOT NULL THEN
        SELECT * INTO coupon FROM public.coupons WHERE id = p_coupon_id FOR UPDATE;
        IF NOT FOUND OR NOT coupon.is_active OR (p_plan = ANY(coupon.applicable_plans)) IS NOT TRUE
           OR coupon.starts_at > clock_timestamp() OR coupon.expires_at <= clock_timestamp()
           OR NOT public.coupon_has_capacity(coupon.id,p_user,ord.id) THEN
            RAISE EXCEPTION 'Coupon unavailable';
        END IF;
        discount_kind := coupon.discount_type;
        discount_value := coupon.discount_value;
    ELSIF p_offer_id IS NOT NULL THEN
        SELECT * INTO offer FROM public.admin_offers WHERE id = p_offer_id FOR UPDATE;
        IF NOT FOUND OR offer.user_id <> p_user OR offer.plan_id <> p_plan
           OR offer.offer_type <> 'plan_discount' OR offer.status <> 'active'
           OR offer.expires_at <= clock_timestamp() OR offer.revoked_at IS NOT NULL OR offer.redeemed_at IS NOT NULL
           OR EXISTS (SELECT 1 FROM public.payment_orders WHERE offer_id=offer.id AND status='created'
                      AND reserved_until > clock_timestamp() AND id <> ord.id)
           OR offer.discount_type IS NULL OR offer.discount_value IS NULL OR offer.discount_value <= 0 THEN
            RAISE EXCEPTION 'Offer unavailable';
        END IF;
        discount_kind := offer.discount_type;
        discount_value := offer.discount_value;
    END IF;
    IF discount_kind IS NOT NULL THEN
        expected_discount := round(CASE WHEN discount_kind = 'percentage'
            THEN p_gross_amount * discount_value / 100 ELSE discount_value END, 2);
        IF expected_discount <= 0 THEN RAISE EXCEPTION 'Invalid promotion'; END IF;
    END IF;
    IF expected_discount <> p_discount_amount THEN RAISE EXCEPTION 'Discount mismatch'; END IF;

    INSERT INTO public.payments(user_id, amount, gross_amount, discount_amount, currency, status,
        method, plan_id, provider_payment_id, provider_order_id, coupon_id, offer_id, metadata)
    VALUES (p_user, p_amount, p_gross_amount, p_discount_amount, p_currency, 'paid',
        'razorpay', p_plan, p_payment, p_order, p_coupon_id, p_offer_id,
        jsonb_build_object('plan', p_plan, 'order_id', p_order)) RETURNING id INTO payment_id;
    IF p_coupon_id IS NOT NULL THEN
        INSERT INTO public.coupon_redemptions(coupon_id,user_id,payment_id,discount_amount)
        VALUES (p_coupon_id,p_user,payment_id,p_discount_amount);
        UPDATE public.coupons SET redemption_count = redemption_count + 1, updated_at = now() WHERE id = p_coupon_id;
    ELSIF p_offer_id IS NOT NULL THEN
        UPDATE public.admin_offers SET status = 'redeemed', redeemed_at = now() WHERE id = p_offer_id;
    END IF;
    UPDATE public.users SET plan = p_plan WHERE id = p_user;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing customer'; END IF;
    UPDATE public.payment_orders SET status = 'paid', updated_at = now() WHERE id = ord.id;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_captured_payment_v2(uuid,text,numeric,numeric,numeric,text,text,text,text,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_captured_payment_v2(uuid,text,numeric,numeric,numeric,text,text,text,text,uuid,uuid)
  TO service_role;


-- Minimal evidence for verified captures only. No signatures, webhook bodies
-- or customer details. This record survives a rolled-back settlement.
CREATE TABLE public.capture_reconciliation (
    provider_payment_id text PRIMARY KEY,
    provider_order_id text NOT NULL,
    amount_paise bigint NOT NULL CHECK (amount_paise > 0),
    currency text NOT NULL CHECK (currency='INR'),
    state text NOT NULL CHECK (state IN ('retry','review','settled','refunded')),
    reason text,
    attempts integer NOT NULL DEFAULT 0,
    refund_reference text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((state='refunded') = (refund_reference IS NOT NULL))
);
ALTER TABLE public.capture_reconciliation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.capture_reconciliation FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE ON public.capture_reconciliation TO service_role;
CREATE POLICY service_capture_reconciliation ON public.capture_reconciliation
    FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE INDEX open_capture_cases ON public.capture_reconciliation(updated_at)
    WHERE state IN ('retry','review');

-- A verified refund is terminal. This operation records evidence only and
-- never initiates movement of funds.
CREATE FUNCTION public.confirm_capture_refund(p_payment text,p_order text,p_paise bigint,p_reference text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    item public.capture_reconciliation%ROWTYPE;
BEGIN
    SELECT * INTO item FROM public.capture_reconciliation WHERE provider_payment_id=p_payment FOR UPDATE;
    IF NOT FOUND OR item.provider_order_id IS DISTINCT FROM p_order OR item.amount_paise IS DISTINCT FROM p_paise
       OR nullif(trim(p_reference),'') IS NULL OR item.state='settled'
       OR EXISTS (SELECT FROM public.payments WHERE provider_payment_id=p_payment AND status='paid') THEN
        RAISE EXCEPTION 'Refund evidence mismatch';
    END IF;
    IF item.state='refunded' THEN
        IF item.refund_reference <> p_reference THEN RAISE EXCEPTION 'Refund evidence mismatch'; END IF;
        RETURN false;
    END IF;
    UPDATE public.capture_reconciliation SET state='refunded',reason=NULL,refund_reference=p_reference,
        updated_at=clock_timestamp() WHERE provider_payment_id=p_payment;
    UPDATE public.payment_orders SET status='cancelled',updated_at=clock_timestamp()
        WHERE provider_order_id=p_order AND status='created';
    RETURN true;
END;
$$;

CREATE FUNCTION public.reconcile_capture(
    p_payment text,p_order text,p_paise bigint,p_currency text,p_status text,
    p_user text,p_plan text,p_receipt text,p_promotions boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    item public.capture_reconciliation%ROWTYPE;
    ord public.payment_orders%ROWTYPE;
    outcome text := 'review';
    problem text;
    applied boolean;
BEGIN
    IF p_payment IS NULL OR p_payment !~ '^pay_[a-zA-Z0-9]+$' OR p_order IS NULL OR p_order !~ '^order_[a-zA-Z0-9]+$'
       OR p_paise IS NULL OR p_paise <= 0 OR p_currency IS DISTINCT FROM 'INR'
       OR p_status IS DISTINCT FROM 'captured' THEN RAISE EXCEPTION 'Invalid capture'; END IF;
    INSERT INTO public.capture_reconciliation(provider_payment_id,provider_order_id,amount_paise,currency,state)
        VALUES(p_payment,p_order,p_paise,p_currency,'retry') ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT item FROM public.capture_reconciliation WHERE provider_payment_id=p_payment FOR UPDATE;
    IF item.provider_order_id <> p_order OR item.amount_paise <> p_paise THEN
        RAISE EXCEPTION 'Capture evidence mismatch';
    END IF;
    IF item.state='refunded' THEN RETURN 'refunded'; END IF;
    SELECT * INTO ord FROM public.payment_orders WHERE provider_order_id=p_order FOR UPDATE;
    IF NOT FOUND AND p_receipt ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        SELECT * INTO ord FROM public.payment_orders WHERE id=p_receipt::uuid
          AND (provider_order_id IS NULL OR provider_order_id=p_order) FOR UPDATE;
    END IF;
    IF ord.id IS NULL THEN problem := 'missing_intent';
    ELSIF ord.user_id::text IS DISTINCT FROM p_user OR ord.plan_id IS DISTINCT FROM p_plan
       OR ord.final_amount * 100 <> p_paise OR ord.currency <> p_currency
       OR ord.id::text IS DISTINCT FROM p_receipt THEN problem := 'intent_mismatch';
    ELSIF item.state='settled' THEN RETURN 'duplicate';
    ELSIF ord.status NOT IN ('created','paid') THEN problem := 'closed_order';
    ELSE
        -- Keep the verified binding even if settlement rolls back. A refund can
        -- then close the correct intent and release its reservation immediately.
        IF ord.provider_order_id IS NULL THEN
            BEGIN
                UPDATE public.payment_orders SET provider_order_id=p_order WHERE id=ord.id;
            EXCEPTION WHEN unique_violation THEN problem := 'payment_conflict';
            END;
        END IF;
        IF ord.status <> 'paid' AND (ord.coupon_id IS NOT NULL OR ord.offer_id IS NOT NULL)
           AND p_promotions IS NOT TRUE THEN problem := 'promotions_disabled'; END IF;
    END IF;
    IF problem IS NULL THEN
        BEGIN
            applied := public.apply_captured_payment_v2(ord.user_id,ord.plan_id,ord.final_amount,ord.gross_amount,
                ord.discount_amount,p_payment,p_order,p_currency,p_status,ord.coupon_id,ord.offer_id);
            outcome := 'settled';
        EXCEPTION
            WHEN raise_exception THEN
                problem := CASE WHEN SQLERRM IN ('Coupon unavailable','Offer unavailable','Discount mismatch','Invalid promotion')
                    THEN 'promotion_unavailable' ELSE 'order_conflict' END;
            WHEN unique_violation THEN problem := 'payment_conflict';
            WHEN OTHERS THEN outcome := 'retry'; problem := 'settlement_failed';
        END;
    END IF;
    IF item.state='settled' THEN RAISE EXCEPTION 'Capture evidence mismatch'; END IF;
    UPDATE public.capture_reconciliation SET state=outcome,reason=problem,attempts=attempts+1,
        updated_at=clock_timestamp() WHERE provider_payment_id=p_payment;
    IF outcome='settled' THEN RETURN CASE WHEN applied THEN 'applied' ELSE 'duplicate' END; END IF;
    RETURN outcome;
END;
$$;
REVOKE ALL ON FUNCTION public.reconcile_capture(text,text,bigint,text,text,text,text,text,boolean),
    public.confirm_capture_refund(text,text,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_capture(text,text,bigint,text,text,text,text,text,boolean),
    public.confirm_capture_refund(text,text,bigint,text) TO service_role;

-- Commercial writes and their minimal audit records commit together.
CREATE FUNCTION public.manage_promotion(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    result uuid;
    previous_plan text;
    target_plan text;
BEGIN
    IF p_action='claim' THEN
        SELECT plan INTO previous_plan FROM public.users WHERE id=p_actor FOR UPDATE;
        SELECT plan_id INTO target_plan FROM public.admin_offers
        WHERE id=p_id AND user_id=p_actor AND offer_type='complimentary_upgrade'
          AND status='active' AND redeemed_at IS NULL AND revoked_at IS NULL
          AND (expires_at IS NULL OR expires_at>clock_timestamp()) FOR UPDATE;
        IF NOT FOUND OR NOT coalesce(array_position(ARRAY['nano','lite','pro','max','enterprise'],previous_plan)
            < array_position(ARRAY['nano','lite','pro','max'],target_plan), false) THEN
            RAISE EXCEPTION 'Offer unavailable';
        END IF;
        UPDATE public.users SET plan=target_plan WHERE id=p_actor;
        UPDATE public.admin_offers SET status='redeemed',redeemed_at=now() WHERE id=p_id RETURNING id INTO result;
    ELSE
        PERFORM 1 FROM public.users WHERE id=p_actor AND role='admin' FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Admin required'; END IF;
        CASE p_action
        WHEN 'coupon.create' THEN
            INSERT INTO public.coupons(code,discount_type,discount_value,applicable_plans,max_redemptions,
                per_user_limit,starts_at,expires_at,created_by)
            VALUES(p_data->>'code',p_data->>'discountType',(p_data->>'discountValue')::numeric,
                ARRAY(SELECT jsonb_array_elements_text(p_data->'plans')),(p_data->>'maxRedemptions')::integer,
                (p_data->>'perUserLimit')::integer,(p_data->>'startsAt')::timestamptz,
                (p_data->>'expiresAt')::timestamptz,p_actor) RETURNING id INTO result;
        WHEN 'coupon.toggle' THEN
            UPDATE public.coupons SET is_active=(p_data->>'active')::boolean,updated_at=now()
            WHERE id=p_id RETURNING id INTO result;
        WHEN 'offer.create' THEN
            INSERT INTO public.admin_offers(user_id,plan_id,offer_type,discount_type,discount_value,expires_at,granted_by)
            VALUES(p_id,p_data->>'planId',p_data->>'offerType',p_data->>'discountType',
                (p_data->>'discountValue')::numeric,(p_data->>'expiresAt')::timestamptz,p_actor) RETURNING id INTO result;
        WHEN 'offer.revoke' THEN
            UPDATE public.admin_offers SET status='revoked',revoked_at=now()
            WHERE id=p_id AND status='active' RETURNING id INTO result;
        WHEN 'limits.update' THEN
            UPDATE public.users SET custom_limits=jsonb_strip_nulls(coalesce(custom_limits,'{}'::jsonb)||p_data)
            WHERE id=p_id RETURNING id INTO result;
        ELSE RAISE EXCEPTION 'Unsupported action';
        END CASE;
    END IF;
    IF result IS NULL THEN RAISE EXCEPTION 'Target unavailable'; END IF;
    INSERT INTO public.audit_logs(user_id,action,target,metadata)
        VALUES(p_actor,'billing.'||p_action,result::text,jsonb_build_object('operation',p_action));
    RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.manage_promotion(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manage_promotion(uuid,text,uuid,jsonb) TO service_role;

-- Resolve the list in one snapshot. A matching membership cannot confer ownership.
CREATE INDEX IF NOT EXISTS project_members_active_user_project
  ON public.project_members(user_id, project_id) WHERE status = 'active';

CREATE FUNCTION public.list_accessible_projects(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH accessible AS (
    SELECT p.id, p.name, p.user_id, p.owner_id, p.slug, p.domain, p.environment, p.tracking_id,
           p.allowed_origins, p.target_url, p.description, p.timezone, p.tracking_enabled,
           p.is_active, p.archived_at, p.created_at, p.updated_at, p.is_pinned,
           coalesce(p.user_id = p_user OR p.owner_id = p_user, false) AS owned, m.role
    FROM public.projects p
    LEFT JOIN public.project_members m ON m.project_id = p.id AND m.user_id = p_user
      AND m.status = 'active' AND m.role IN ('viewer','analyst','editor','admin')
    WHERE p.user_id = p_user OR p.owner_id = p_user OR m.project_id IS NOT NULL
  )
  SELECT coalesce(jsonb_agg(
    (to_jsonb(a) - 'owned' - 'role' - 'user_id' - 'owner_id') ||
    jsonb_build_object('isOwner', a.owned, 'memberRole', CASE WHEN a.owned THEN 'owner' ELSE a.role END,
                       'is_pinned', a.owned AND a.is_pinned) ||
    CASE WHEN a.owned THEN jsonb_build_object('user_id',a.user_id,'owner_id',a.owner_id) ELSE '{}'::jsonb END
    ORDER BY a.created_at DESC, a.id
  ), '[]'::jsonb) FROM accessible a;
$$;

REVOKE ALL ON FUNCTION public.list_accessible_projects(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_accessible_projects(uuid) TO service_role;

-- Project locks serialize invitations. Lock the owner policy inputs before
-- using the limits resolved by the server's shared entitlement catalog.
CREATE OR REPLACE FUNCTION public.transition_project_invitation(
  p_project uuid, p_actor uuid, p_action text, p_hash text,
  p_invitation uuid, p_email text, p_role text, p_policy jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  owner_id_ uuid;
  actor_email text;
  owner_snapshot jsonb;
  inv public.project_invitations%ROWTYPE;
  member public.project_members%ROWTYPE;
  used_seats integer;
  seat_limit integer;
  next_status text;
  recipient uuid;
BEGIN
  SELECT coalesce(p.owner_id,p.user_id) INTO owner_id_ FROM public.projects p
    WHERE p.id=p_project FOR UPDATE;
  IF owner_id_ IS NULL THEN RETURN '{"error":"missing"}'; END IF;
  SELECT lower(trim(email)) INTO actor_email FROM public.users WHERE id=p_actor FOR SHARE;
  IF actor_email IS NULL OR (p_action IN ('create','revoke') AND p_actor <> owner_id_) THEN
    RETURN '{"error":"forbidden"}';
  END IF;

  IF p_action IN ('accept','reject','revoke') THEN
    SELECT i.* INTO inv FROM public.project_invitations i WHERE i.project_id=p_project
      AND CASE WHEN p_action='revoke' THEN i.id=p_invitation ELSE i.token_hash=p_hash END FOR UPDATE;
    IF NOT FOUND THEN RETURN '{"error":"missing"}'; END IF;
    IF p_action <> 'revoke' AND lower(trim(inv.invited_email)) <> actor_email THEN
      RETURN '{"error":"forbidden"}';
    END IF;
    IF inv.status <> 'pending' THEN RETURN '{"error":"inactive"}'; END IF;
    p_role := inv.role;
  ELSIF p_action IS DISTINCT FROM 'create' THEN
    RETURN '{"error":"forbidden"}';
  END IF;

  IF p_action IN ('create','accept') THEN
    SELECT jsonb_build_object('plan',to_jsonb(u)->'plan','custom_limits',to_jsonb(u)->'custom_limits')
      INTO owner_snapshot FROM public.users u WHERE u.id=owner_id_ FOR SHARE;
    IF NOT FOUND OR owner_snapshot IS DISTINCT FROM p_policy->'snapshot' THEN
      RETURN '{"error":"stale"}';
    END IF;
    seat_limit := (p_policy->>'limit')::integer;
    IF (p_policy->>'enabled')::boolean IS NOT TRUE OR
       (owner_snapshot->>'plan' IS NOT NULL AND seat_limit IS NULL) THEN
      RETURN '{"error":"limit"}';
    END IF;
    IF p_role NOT IN ('admin','analyst','viewer') OR
       (p_role='analyst' AND (p_policy->>'analyst')::boolean IS NOT TRUE) THEN
      RETURN '{"error":"forbidden"}';
    END IF;
    SELECT 1 + count(*) INTO used_seats FROM public.project_members
      WHERE project_id=p_project AND user_id<>owner_id_ AND status='active';
  END IF;

  IF p_action='create' THEN
    p_email := lower(trim(p_email));
    IF p_email IS NULL OR p_email=actor_email OR position('@' IN p_email)=0 THEN
      RETURN '{"error":"forbidden"}';
    END IF;
    UPDATE public.project_invitations SET status='expired'
      WHERE project_id=p_project AND status='pending' AND expires_at<=clock_timestamp();
    SELECT id INTO recipient FROM public.users WHERE lower(email)=p_email;
    IF EXISTS (SELECT FROM public.project_invitations WHERE project_id=p_project
               AND status='pending' AND lower(invited_email)=p_email)
       OR EXISTS (SELECT FROM public.project_members WHERE project_id=p_project AND user_id=recipient) THEN
      RETURN '{"error":"duplicate"}';
    END IF;
    IF seat_limit IS NOT NULL AND used_seats + (SELECT count(*) FROM public.project_invitations
       WHERE project_id=p_project AND status='pending') >= seat_limit THEN
      RETURN '{"error":"limit"}';
    END IF;
    INSERT INTO public.project_invitations(project_id,invited_by,invited_email,role,token_hash)
      VALUES(p_project,p_actor,p_email,p_role,p_hash) RETURNING * INTO STRICT inv;
    RETURN jsonb_build_object('recipient',recipient,'invitation',jsonb_build_object(
      'id',inv.id,'project_id',p_project,'invited_email',p_email,'role',inv.role,
      'status',inv.status,'expires_at',inv.expires_at,'created_at',inv.created_at));
  END IF;

  IF inv.expires_at<=clock_timestamp() THEN
    UPDATE public.project_invitations SET status='expired' WHERE id=inv.id AND status='pending';
    RETURN '{"error":"expired"}';
  END IF;
  IF p_action='accept' THEN
    IF p_actor=owner_id_ OR EXISTS (SELECT FROM public.project_members WHERE project_id=p_project AND user_id=p_actor)
      THEN RETURN '{"error":"duplicate"}'; END IF;
    IF used_seats>=seat_limit THEN RETURN '{"error":"limit"}'; END IF;
    INSERT INTO public.project_members(project_id,user_id,role,status)
      VALUES(p_project,p_actor,inv.role,'active') RETURNING * INTO STRICT member;
  END IF;
  next_status := CASE p_action WHEN 'accept' THEN 'accepted' WHEN 'reject' THEN 'rejected' ELSE 'revoked' END;
  UPDATE public.project_invitations SET status=next_status,responded_at=clock_timestamp()
    WHERE id=inv.id AND status='pending' RETURNING * INTO STRICT inv;
  IF inv.status IS DISTINCT FROM next_status THEN RAISE EXCEPTION 'Invitation transition failed'; END IF;
  RETURN jsonb_build_object('status',inv.status,'member',CASE WHEN p_action='accept' THEN
    jsonb_build_object('id',member.id,'project_id',member.project_id,'user_id',member.user_id,
      'role',member.role,'status',member.status,'created_at',member.created_at) END);
END;
$$;

CREATE OR REPLACE FUNCTION public.rotate_project_api_key(
  p_project uuid, p_actor uuid, p_key uuid, p_prefix text, p_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  previous_name text;
  replacement public.api_keys%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.projects WHERE id=p_project AND (user_id=p_actor OR owner_id=p_actor) FOR SHARE;
  IF NOT FOUND THEN
    PERFORM 1 FROM public.project_members WHERE project_id=p_project AND user_id=p_actor
      AND status='active' AND role IN ('admin','editor') FOR SHARE;
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  UPDATE public.api_keys SET revoked_at=clock_timestamp()
    WHERE project_id=p_project AND id=p_key AND revoked_at IS NULL
    RETURNING name INTO previous_name;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.api_keys(project_id,name,key_prefix,key_hash)
    VALUES(p_project,coalesce(nullif(previous_name,''),'API Key') || ' (rotated)',p_prefix,p_hash)
    RETURNING * INTO STRICT replacement;
  RETURN jsonb_build_object('id',replacement.id,'project_id',replacement.project_id,
    'name',replacement.name,'key_prefix',replacement.key_prefix,'expires_at',replacement.expires_at,
    'revoked_at',replacement.revoked_at,'created_at',replacement.created_at);
END;
$$;

REVOKE ALL ON FUNCTION public.transition_project_invitation(uuid,uuid,text,text,uuid,text,text,jsonb),
  public.rotate_project_api_key(uuid,uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_project_invitation(uuid,uuid,text,text,uuid,text,text,jsonb),
  public.rotate_project_api_key(uuid,uuid,uuid,text,text) TO service_role;

-- Browser clients use the API. Do not rely on a database's default ACLs
-- or legacy member policies to protect server-managed identity and access data.
REVOKE ALL ON TABLE public.users, public.user_sessions, public.projects,
  public.project_members, public.project_invitations, public.api_keys
  FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users, public.user_sessions,
  public.projects, public.project_members, public.project_invitations, public.api_keys
  TO service_role;

-- A password change and the invalidation of existing credentials must commit together.
-- Service-role callers retain the existing API contract. No client grants are added.
CREATE OR REPLACE FUNCTION public.revoke_sessions_on_password_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.user_sessions
     SET revoked_at = pg_catalog.statement_timestamp()
   WHERE user_id = NEW.id
     AND purpose IN ('session', 'password_reset')
     AND revoked_at IS NULL;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_sessions_on_password_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS revoke_sessions_on_password_change ON public.users;
CREATE TRIGGER revoke_sessions_on_password_change
AFTER UPDATE OF password_hash ON public.users
FOR EACH ROW WHEN (OLD.password_hash IS DISTINCT FROM NEW.password_hash)
EXECUTE FUNCTION public.revoke_sessions_on_password_change();

-- Cloud organization directory. Association never grants access to project data.
CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS organizations_owner_idx ON public.organizations(owner_id);

CREATE TABLE IF NOT EXISTS public.organization_members (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','admin','member','viewer')),
  status text NOT NULL CHECK (status IN ('pending','active')),
  CHECK (role <> 'owner' OR status = 'active'),
  PRIMARY KEY (organization_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS organization_one_owner_idx
  ON public.organization_members(organization_id) WHERE role = 'owner';
CREATE INDEX IF NOT EXISTS organization_members_user_idx ON public.organization_members(user_id);

CREATE TABLE IF NOT EXISTS public.organization_projects (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS organization_projects_org_idx ON public.organization_projects(organization_id);

DO $policies$
DECLARE
  tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['organizations','organization_members','organization_projects'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', tab);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', tab);
    EXECUTE format('DROP POLICY IF EXISTS api_only ON public.%I', tab);
    EXECUTE format('CREATE POLICY api_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', tab);
  END LOOP;
END;
$policies$;

CREATE OR REPLACE FUNCTION public.list_organizations(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'name', o.name, 'role', me.role, 'status', me.status,
    'members', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.user_id, 'email', u.email, 'role', m.role, 'status', m.status
      ) ORDER BY u.email)
      FROM public.organization_members m JOIN public.users u ON u.id = m.user_id
      WHERE m.organization_id = o.id
        AND (m.user_id = p_user OR (me.status = 'active' AND me.role IN ('owner','admin')))
    ), '[]'::jsonb),
    'projects', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) ORDER BY p.name, p.id)
      FROM public.organization_projects op JOIN public.projects p ON p.id = op.project_id
      WHERE op.organization_id = o.id AND me.status = 'active'
        AND (p.owner_id = o.owner_id OR p.user_id = o.owner_id)
        AND (p.owner_id = p_user OR p.user_id = p_user OR EXISTS (
          SELECT 1 FROM public.project_members pm
          WHERE pm.project_id = p.id AND pm.user_id = p_user AND pm.status = 'active'
            AND pm.role IN ('admin','editor','analyst','viewer')
        ))
    ), '[]'::jsonb)
  ) ORDER BY o.name, o.id), '[]'::jsonb)
  FROM public.organization_members me JOIN public.organizations o ON o.id = me.organization_id
  WHERE me.user_id = p_user;
$$;

CREATE OR REPLACE FUNCTION public.manage_organization(
  p_user uuid, p_action text, p_org uuid DEFAULT NULL, p_name text DEFAULT NULL,
  p_email text DEFAULT NULL, p_role text DEFAULT NULL, p_member uuid DEFAULT NULL,
  p_project uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  org_id uuid := p_org;
  actor text;
  membership text;
  target uuid;
  target_role text;
  invalid CONSTANT jsonb := '{"error":"INVALID_INPUT"}';
  missing CONSTANT jsonb := '{"error":"NOT_FOUND"}';
  denied CONSTANT jsonb := '{"error":"FORBIDDEN"}';
  conflict CONSTANT jsonb := '{"error":"CONFLICT"}';
BEGIN
  IF p_action IN ('create','rename') AND
    (p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 100) THEN RETURN invalid; END IF;
  IF p_action = 'create' THEN
    INSERT INTO public.organizations(owner_id, name) VALUES (p_user, btrim(p_name)) RETURNING id INTO org_id;
    INSERT INTO public.organization_members(organization_id, user_id, role, status)
      VALUES (org_id, p_user, 'owner', 'active');
  ELSE
    -- Lock the organization first, then read current authorization in a new
    -- statement so queued requests see revocations committed by earlier writers.
    PERFORM 1 FROM public.organizations WHERE id = org_id FOR UPDATE;
    IF NOT FOUND THEN RETURN missing; END IF;
    SELECT role, status INTO actor, membership FROM public.organization_members
      WHERE organization_id = org_id AND user_id = p_user;
    IF NOT FOUND THEN RETURN missing; END IF;
    IF p_action = 'accept' THEN
      IF membership <> 'pending' THEN RETURN conflict; END IF;
      UPDATE public.organization_members SET status = 'active'
        WHERE organization_id = org_id AND user_id = p_user;
    ELSIF p_action = 'remove' AND p_member = p_user THEN
      IF actor = 'owner' THEN RETURN denied; END IF;
      DELETE FROM public.organization_members WHERE organization_id = org_id AND user_id = p_user;
    ELSIF membership <> 'active' OR actor NOT IN ('owner','admin') THEN
      RETURN denied;
    ELSIF p_action IN ('invite','role','remove') THEN
      IF p_action <> 'remove' THEN
        IF p_role IS NULL OR p_role NOT IN ('admin','member','viewer') THEN RETURN invalid; END IF;
        IF p_role = 'admin' AND actor <> 'owner' THEN RETURN denied; END IF;
      END IF;
      IF p_action = 'invite' THEN
        SELECT id INTO target FROM public.users WHERE email = lower(btrim(p_email)) AND is_verified;
        IF NOT FOUND THEN RETURN missing; END IF;
        INSERT INTO public.organization_members(organization_id,user_id,role,status)
          VALUES (org_id,target,p_role,'pending') ON CONFLICT DO NOTHING;
        IF NOT FOUND THEN RETURN conflict; END IF;
      ELSE
        SELECT role INTO target_role FROM public.organization_members
          WHERE organization_id = org_id AND user_id = p_member;
        IF NOT FOUND THEN RETURN missing; END IF;
        IF target_role = 'owner' OR (target_role = 'admin' AND actor <> 'owner') THEN RETURN denied; END IF;
        IF p_action = 'role' THEN
          UPDATE public.organization_members SET role = p_role
            WHERE organization_id = org_id AND user_id = p_member;
        ELSE
          DELETE FROM public.organization_members WHERE organization_id = org_id AND user_id = p_member;
        END IF;
      END IF;
    ELSIF actor <> 'owner' THEN
      RETURN denied;
    ELSIF p_action = 'rename' THEN
      UPDATE public.organizations SET name = btrim(p_name) WHERE id = org_id;
    ELSIF p_action = 'delete' THEN
      DELETE FROM public.organizations WHERE id = org_id;
    ELSIF p_action IN ('attach','detach') THEN
      PERFORM 1 FROM public.projects WHERE id = p_project
        AND (owner_id = p_user OR user_id = p_user) FOR UPDATE;
      IF NOT FOUND THEN RETURN missing; END IF;
      IF p_action = 'attach' THEN
        INSERT INTO public.organization_projects(project_id, organization_id)
          VALUES (p_project, org_id) ON CONFLICT DO NOTHING;
        IF NOT FOUND THEN RETURN conflict; END IF;
      ELSE
        DELETE FROM public.organization_projects WHERE project_id = p_project AND organization_id = org_id;
        IF NOT FOUND THEN RETURN missing; END IF;
      END IF;
    ELSE
      RETURN invalid;
    END IF;
  END IF;
  INSERT INTO public.audit_logs(user_id, action, target, metadata)
    VALUES (p_user, 'organization.' || p_action, org_id::text,
      jsonb_strip_nulls(jsonb_build_object(
        'member', CASE WHEN p_action = 'invite' THEN target WHEN p_action IN ('role','remove') THEN p_member END,
        'role', CASE WHEN p_action IN ('invite','role') THEN p_role END,
        'project', CASE WHEN p_action IN ('attach','detach') THEN p_project END
      )));
  RETURN jsonb_build_object('id', org_id);
END;
$$;
REVOKE ALL ON FUNCTION public.list_organizations(uuid),
  public.manage_organization(uuid,text,uuid,text,text,text,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_organizations(uuid),
  public.manage_organization(uuid,text,uuid,text,text,text,uuid,uuid) TO service_role;

-- WebPulse Status foundation

-- 20261222060000_status_pages.sql
-- Cloud only. Parent ownership is immutable. Archived slugs remain reserved.
CREATE TABLE IF NOT EXISTS public.status_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
    AND slug NOT IN ('webpulse','platform','api','status','admin','www','app','beta','cdn','docs','p')),
  color text CHECK (color ~ '^#[a-fA-F0-9]{6}$'),
  published boolean NOT NULL DEFAULT false,
  revision bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CHECK (archived_at IS NULL OR NOT published)
);
CREATE INDEX IF NOT EXISTS status_pages_org_idx ON public.status_pages(organization_id, created_at, id)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS public.status_components (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  position integer NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 10000),
  visible boolean NOT NULL DEFAULT false,
  UNIQUE (page_id, id)
);
CREATE INDEX IF NOT EXISTS status_components_order_idx ON public.status_components(page_id,position,id);

-- Use the same lock as manage_organization, then re-read membership in a new
-- statement. Resolve child requests from their stored parent, never a body ID.
CREATE OR REPLACE FUNCTION public.status_access(p_actor uuid, p_org uuid, p_page uuid, p_manager boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  org uuid := p_org;
  owner_user uuid;
  actor_role text;
  policy jsonb;
BEGIN
  IF p_page IS NOT NULL THEN
    SELECT organization_id INTO org FROM public.status_pages WHERE id=p_page;
  END IF;
  SELECT owner_id INTO owner_user FROM public.organizations WHERE id=org FOR UPDATE;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
  SELECT role INTO actor_role FROM public.organization_members
    WHERE organization_id=org AND user_id=p_actor AND status='active';
  IF NOT FOUND OR (actor_role='owner' AND owner_user<>p_actor) THEN RAISE SQLSTATE 'PT404'; END IF;
  IF p_page IS NOT NULL THEN
    PERFORM 1 FROM public.status_pages WHERE id=p_page AND organization_id=org AND archived_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
  END IF;
  IF p_manager AND actor_role NOT IN ('owner','admin') THEN RAISE SQLSTATE 'PT403'; END IF;
  SELECT custom_limits INTO policy FROM public.users WHERE id=owner_user;
  IF policy #> '{features,status_pages}' IS DISTINCT FROM 'true'::jsonb THEN RAISE SQLSTATE 'PT403'; END IF;
  RETURN policy->'status';
END;
$$;

-- Audit only server-derived IDs and fixed action names. No request metadata.
CREATE OR REPLACE FUNCTION public.status_record(p_actor uuid,p_page uuid,p_action text,p_target uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.status_pages SET revision=revision+1 WHERE id=p_page;
  INSERT INTO public.audit_logs(user_id,action,target,metadata)
    VALUES (p_actor,'status.'||p_action,p_target::text,jsonb_build_object('page_id',p_page));
END;
$$;

CREATE OR REPLACE FUNCTION public.status_pages_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  org uuid;
  page uuid;
  policy jsonb;
  result jsonb;
  target uuid;
BEGIN
  IF p_action IN ('page.list','page.create') THEN
    org := (p_data->>'organizationId')::uuid;
  ELSIF p_action IN ('component.get','component.edit','component.delete') THEN
    SELECT page_id INTO page FROM public.status_components WHERE id=p_id;
  ELSE
    page := p_id;
  END IF;
  policy := public.status_access(p_actor,org,page,p_action NOT IN ('page.list','page.get','component.list','component.get'));
  CASE p_action
    WHEN 'page.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY created_at,id),'[]')
        FROM public.status_pages p WHERE organization_id=org AND archived_at IS NULL);
    WHEN 'page.get' THEN
      RETURN (SELECT to_jsonb(p) FROM public.status_pages p WHERE id=page);
    WHEN 'page.create' THEN
      IF jsonb_typeof(policy->'pages') IS DISTINCT FROM 'number'
        OR (SELECT count(*) FROM public.status_pages WHERE organization_id=org AND archived_at IS NULL)
          >= (policy->>'pages')::integer THEN RAISE SQLSTATE 'PT409'; END IF;
      INSERT INTO public.status_pages(organization_id,name,slug,color)
        VALUES(org,p_data->>'name',p_data->>'slug',p_data->>'color') RETURNING id INTO page;
    WHEN 'page.edit' THEN
      UPDATE public.status_pages SET name=coalesce(p_data->>'name',name),
        slug=coalesce(p_data->>'slug',slug),color=coalesce(p_data->>'color',color) WHERE id=page;
    WHEN 'page.publish','page.unpublish','page.archive' THEN
      UPDATE public.status_pages SET published=p_action='page.publish',
        archived_at=CASE WHEN p_action='page.archive' THEN now() END WHERE id=page;
    WHEN 'component.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY position,id),'[]')
        FROM public.status_components c WHERE page_id=page);
    WHEN 'component.get' THEN
      SELECT to_jsonb(c) INTO result FROM public.status_components c WHERE id=p_id AND page_id=page;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
      RETURN result;
    WHEN 'component.create' THEN
      INSERT INTO public.status_components AS c(page_id,name,position,visible)
        VALUES(page,p_data->>'name',coalesce((p_data->>'position')::integer,0),
          coalesce((p_data->>'visible')::boolean,false)) RETURNING id,to_jsonb(c) INTO target,result;
    WHEN 'component.edit' THEN
      UPDATE public.status_components AS c SET name=coalesce(p_data->>'name',name),
        position=coalesce((p_data->>'position')::integer,position),visible=coalesce((p_data->>'visible')::boolean,visible)
        WHERE id=p_id AND page_id=page RETURNING id,to_jsonb(c) INTO target,result;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
    WHEN 'component.delete' THEN
      DELETE FROM public.status_components WHERE id=p_id AND page_id=page RETURNING id INTO target;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
      result := jsonb_build_object('id',target);
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
  PERFORM public.status_record(p_actor,page,p_action,coalesce(target,page));
  RETURN coalesce(result,(SELECT to_jsonb(p) FROM public.status_pages p WHERE id=page));
END;
$$;

DO $policies$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['status_pages','status_components'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',tab);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role',tab);
    EXECUTE format('DROP POLICY IF EXISTS api_only ON public.%I',tab);
    EXECUTE format('CREATE POLICY api_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',tab);
  END LOOP;
END;
$policies$;

REVOKE ALL ON FUNCTION public.status_access(uuid,uuid,uuid,boolean),
  public.status_record(uuid,uuid,text,uuid),
  public.status_pages_api(uuid,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.status_access(uuid,uuid,uuid,boolean),
  public.status_record(uuid,uuid,text,uuid),
  public.status_pages_api(uuid,text,uuid,jsonb) TO service_role;

-- 20261222060100_status_monitors.sql
-- Configuration only. No client can set verification or enable a probe.
CREATE TABLE IF NOT EXISTS public.status_monitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  component_id uuid NOT NULL,
  FOREIGN KEY (page_id,component_id) REFERENCES public.status_components(page_id,id) DEFERRABLE INITIALLY DEFERRED,
  target_url text NOT NULL CHECK (length(target_url) <= 2048 AND target_url ~ '^https?://[a-z0-9.-]+/[^?#]*$'),
  interval_seconds integer NOT NULL CHECK (interval_seconds IN (30,60,300)),
  expected_code integer NOT NULL DEFAULT 200 CHECK (expected_code BETWEEN 100 AND 599),
  timeout_ms integer NOT NULL DEFAULT 5000 CHECK (timeout_ms BETWEEN 500 AND 10000),
  version integer NOT NULL DEFAULT 1,
  challenge uuid NOT NULL DEFAULT gen_random_uuid(),
  challenge_expires_at timestamptz NOT NULL DEFAULT now()+interval '1 hour',
  verified_until timestamptz,
  enabled boolean NOT NULL DEFAULT false CHECK (NOT enabled)
);
CREATE INDEX IF NOT EXISTS status_monitors_component_idx ON public.status_monitors(page_id,component_id);

CREATE OR REPLACE FUNCTION public.status_monitors_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  page uuid;
  component uuid;
  org uuid;
  policy jsonb;
  monitor public.status_monitors;
  changed boolean;
  cadence integer;
BEGIN
  IF p_action='monitor.list' THEN
    page := p_id;
  ELSIF p_action='monitor.create' THEN
    component := (p_data->>'componentId')::uuid;
    SELECT page_id INTO page FROM public.status_components WHERE id=component;
  ELSE
    SELECT page_id INTO page FROM public.status_monitors WHERE id=p_id;
  END IF;
  policy := public.status_access(p_actor,NULL,page,true);
  SELECT organization_id INTO org FROM public.status_pages WHERE id=page;
  IF p_action='monitor.list' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY id),'[]') FROM public.status_monitors m WHERE page_id=page);
  END IF;
  IF p_action<>'monitor.create' THEN
    SELECT * INTO monitor FROM public.status_monitors WHERE page_id=page AND id=p_id;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
  END IF;
  IF p_action IN ('monitor.create','monitor.edit') THEN
    cadence := coalesce((p_data->>'intervalSeconds')::integer,monitor.interval_seconds);
    IF jsonb_typeof(policy->'minInterval') IS DISTINCT FROM 'number'
       OR (policy->>'minInterval')::integer NOT IN (30,60,300)
       OR cadence < (policy->>'minInterval')::integer THEN RAISE SQLSTATE 'PT403'; END IF;
  END IF;
  CASE p_action
    WHEN 'monitor.get' THEN RETURN to_jsonb(monitor);
    WHEN 'monitor.create' THEN
      PERFORM 1 FROM public.status_components WHERE id=component AND page_id=page;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
      IF jsonb_typeof(policy->'monitors') IS DISTINCT FROM 'number'
        OR (SELECT count(*) FROM public.status_monitors m JOIN public.status_pages p ON p.id=m.page_id
          WHERE p.organization_id=org AND p.archived_at IS NULL) >= (policy->>'monitors')::integer
        THEN RAISE SQLSTATE 'PT409'; END IF;
      INSERT INTO public.status_monitors(page_id,component_id,target_url,interval_seconds,expected_code,timeout_ms)
        VALUES(page,component,p_data->>'targetUrl',cadence,coalesce((p_data->>'expectedCode')::integer,200),
          coalesce((p_data->>'timeoutMs')::integer,5000)) RETURNING * INTO monitor;
    WHEN 'monitor.edit','monitor.challenge' THEN
      changed := p_action='monitor.challenge' OR
        (p_data ? 'targetUrl' AND p_data->>'targetUrl'<>monitor.target_url);
      UPDATE public.status_monitors SET
        target_url=coalesce(p_data->>'targetUrl',target_url),
        interval_seconds=coalesce(cadence,interval_seconds),
        expected_code=coalesce((p_data->>'expectedCode')::integer,expected_code),
        timeout_ms=coalesce((p_data->>'timeoutMs')::integer,timeout_ms),
        version=version+1, enabled=false,
        challenge=CASE WHEN changed THEN gen_random_uuid() ELSE challenge END,
        challenge_expires_at=CASE WHEN changed THEN now()+interval '1 hour' ELSE challenge_expires_at END,
        verified_until=CASE WHEN changed THEN NULL ELSE verified_until END
        WHERE id=p_id RETURNING * INTO monitor;
    WHEN 'monitor.delete' THEN DELETE FROM public.status_monitors WHERE id=p_id;
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
  PERFORM public.status_record(p_actor,page,p_action,monitor.id);
  IF p_action='monitor.delete' THEN RETURN jsonb_build_object('id',monitor.id); END IF;
  RETURN to_jsonb(monitor);
END;
$$;

DO $policies$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['status_monitors'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',tab);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role',tab);
    EXECUTE format('DROP POLICY IF EXISTS api_only ON public.%I',tab);
    EXECUTE format('CREATE POLICY api_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',tab);
  END LOOP;
END;
$policies$;

REVOKE ALL ON FUNCTION public.status_monitors_api(uuid,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.status_monitors_api(uuid,text,uuid,jsonb) TO service_role;

-- 20261222060200_status_operations.sql
CREATE TABLE IF NOT EXISTS public.status_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  severity text NOT NULL CHECK (severity IN ('minor','major','critical')),
  state text NOT NULL DEFAULT 'investigating' CHECK (state IN ('investigating','identified','monitoring','resolved')),
  visible boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolved_at timestamptz,
  CHECK ((state='resolved') = (resolved_at IS NOT NULL) AND (resolved_at IS NULL OR resolved_at>=started_at)),
  UNIQUE(page_id,id)
);
CREATE INDEX IF NOT EXISTS status_incidents_timeline_idx ON public.status_incidents(page_id,started_at,id);
CREATE INDEX IF NOT EXISTS status_incidents_state_idx ON public.status_incidents(page_id,state);

CREATE TABLE IF NOT EXISTS public.status_incident_updates (
  incident_id uuid NOT NULL REFERENCES public.status_incidents(id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence>0),
  message text CHECK (length(btrim(message)) BETWEEN 1 AND 2000),
  internal_note text CHECK (length(btrim(internal_note)) BETWEEN 1 AND 2000),
  visible boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (message IS NOT NULL OR (NOT visible AND internal_note IS NOT NULL)),
  PRIMARY KEY(incident_id,sequence)
);

CREATE TABLE IF NOT EXISTS public.status_maintenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  visible boolean NOT NULL DEFAULT false,
  CHECK (ends_at>starts_at),
  UNIQUE(page_id,id)
);
CREATE INDEX IF NOT EXISTS status_maintenance_timeline_idx ON public.status_maintenance(page_id,starts_at,id);

-- A referenced component cannot be removed to accidentally disclose a hidden event.
CREATE TABLE IF NOT EXISTS public.status_incident_components (
  page_id uuid NOT NULL,
  incident_id uuid NOT NULL,
  component_id uuid NOT NULL,
  PRIMARY KEY(incident_id,component_id),
  FOREIGN KEY(page_id,incident_id) REFERENCES public.status_incidents(page_id,id) ON DELETE CASCADE,
  FOREIGN KEY(page_id,component_id) REFERENCES public.status_components(page_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE IF NOT EXISTS public.status_maintenance_components (
  page_id uuid NOT NULL,
  maintenance_id uuid NOT NULL,
  component_id uuid NOT NULL,
  PRIMARY KEY(maintenance_id,component_id),
  FOREIGN KEY(page_id,maintenance_id) REFERENCES public.status_maintenance(page_id,id) ON DELETE CASCADE,
  FOREIGN KEY(page_id,component_id) REFERENCES public.status_components(page_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX IF NOT EXISTS status_incident_component_idx ON public.status_incident_components(page_id,component_id);
CREATE INDEX IF NOT EXISTS status_maintenance_component_idx ON public.status_maintenance_components(page_id,component_id);

CREATE OR REPLACE FUNCTION public.status_operations_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  page uuid;
  target uuid := p_id;
  incident public.status_incidents;
  maintenance public.status_maintenance;
  entry public.status_incident_updates;
  components uuid[];
  next_state text := p_data->>'state';
  states text[] := ARRAY['investigating','identified','monitoring','resolved'];
  result jsonb;
BEGIN
  IF p_action='incident.create' THEN
    page := (p_data->>'pageId')::uuid;
  ELSIF p_action IN ('incident.list','maintenance.list','maintenance.create') THEN
    page := p_id;
  ELSIF p_action IN ('maintenance.edit','maintenance.delete') THEN
    SELECT page_id INTO page FROM public.status_maintenance WHERE id=p_id;
  ELSE
    SELECT page_id INTO page FROM public.status_incidents WHERE id=p_id;
  END IF;
  PERFORM public.status_access(p_actor,NULL,page,true);
  IF p_data ? 'componentIds' THEN
    components := ARRAY(SELECT jsonb_array_elements_text(p_data->'componentIds')::uuid);
    IF cardinality(components) NOT BETWEEN 1 AND 50 OR cardinality(components) <>
      (SELECT count(*) FROM public.status_components WHERE page_id=page AND id=ANY(components))
      THEN RAISE SQLSTATE 'PT400'; END IF;
  END IF;

  CASE p_action
    WHEN 'incident.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY started_at DESC,id DESC),'[]')
        FROM public.status_incidents i WHERE page_id=page);
    WHEN 'incident.create' THEN
      INSERT INTO public.status_incidents(page_id,title,severity,visible)
        VALUES(page,p_data->>'title',p_data->>'severity',coalesce((p_data->>'visible')::boolean,false))
        RETURNING * INTO incident;
      target := incident.id;
    WHEN 'incident.get','incident.edit','update.create' THEN
      SELECT * INTO incident FROM public.status_incidents WHERE id=p_id AND page_id=page;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
      IF p_action='incident.edit' THEN
        IF next_state IS NOT NULL AND array_position(states,next_state)
          IS DISTINCT FROM array_position(states,incident.state)+1 THEN RAISE SQLSTATE 'PT409'; END IF;
        UPDATE public.status_incidents SET
          title=coalesce(p_data->>'title',title), severity=coalesce(p_data->>'severity',severity),
          visible=coalesce((p_data->>'visible')::boolean,visible), state=coalesce(next_state,state),
          resolved_at=CASE WHEN next_state='resolved' THEN clock_timestamp() ELSE resolved_at END
          WHERE id=p_id RETURNING * INTO incident;
      ELSIF p_action='update.create' THEN
        INSERT INTO public.status_incident_updates(incident_id,sequence,message,internal_note,visible)
          SELECT p_id,coalesce(max(sequence),0)+1,p_data->>'message',p_data->>'internalNote',
            coalesce((p_data->>'visible')::boolean,false)
          FROM public.status_incident_updates WHERE incident_id=p_id RETURNING * INTO entry;
        result := to_jsonb(entry);
      END IF;
    WHEN 'maintenance.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(m) || jsonb_build_object('component_ids',
        ARRAY(SELECT component_id FROM public.status_maintenance_components WHERE maintenance_id=m.id ORDER BY component_id))
        ORDER BY starts_at DESC,id DESC),'[]') FROM public.status_maintenance m WHERE page_id=page);
    WHEN 'maintenance.create' THEN
      INSERT INTO public.status_maintenance(page_id,title,starts_at,ends_at,visible)
        VALUES(page,p_data->>'title',(p_data->>'startsAt')::timestamptz,(p_data->>'endsAt')::timestamptz,
          coalesce((p_data->>'visible')::boolean,false)) RETURNING * INTO maintenance;
      target := maintenance.id;
    WHEN 'maintenance.edit' THEN
      UPDATE public.status_maintenance SET title=coalesce(p_data->>'title',title),
        starts_at=coalesce((p_data->>'startsAt')::timestamptz,starts_at),
        ends_at=coalesce((p_data->>'endsAt')::timestamptz,ends_at),
        visible=coalesce((p_data->>'visible')::boolean,visible)
        WHERE id=p_id AND page_id=page RETURNING * INTO maintenance;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
    WHEN 'maintenance.delete' THEN
      DELETE FROM public.status_maintenance WHERE id=p_id AND page_id=page;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
      result := jsonb_build_object('id',target);
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
  IF p_action IN ('incident.create','maintenance.create') AND components IS NULL THEN RAISE SQLSTATE 'PT400'; END IF;
  IF result IS NULL AND incident.id IS NOT NULL THEN
    IF components IS NOT NULL THEN
      DELETE FROM public.status_incident_components WHERE incident_id=target;
      INSERT INTO public.status_incident_components SELECT page,target,unnest(components);
    END IF;
    result := to_jsonb(incident) || jsonb_build_object('component_ids',
      ARRAY(SELECT component_id FROM public.status_incident_components WHERE incident_id=target ORDER BY component_id),
      'updates',(SELECT coalesce(jsonb_agg(to_jsonb(u) ORDER BY sequence),'[]')
        FROM public.status_incident_updates u WHERE incident_id=target));
  ELSIF result IS NULL THEN
    IF components IS NOT NULL THEN
      DELETE FROM public.status_maintenance_components WHERE maintenance_id=target;
      INSERT INTO public.status_maintenance_components SELECT page,target,unnest(components);
    END IF;
    result := to_jsonb(maintenance) || jsonb_build_object('component_ids',
      ARRAY(SELECT component_id FROM public.status_maintenance_components WHERE maintenance_id=target ORDER BY component_id));
  END IF;
  IF p_action<>'incident.get' THEN PERFORM public.status_record(p_actor,page,p_action,target); END IF;
  RETURN result;
END;
$$;

DO $policies$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['status_incidents','status_incident_updates','status_maintenance','status_incident_components','status_maintenance_components'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',tab);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role',tab);
    EXECUTE format('DROP POLICY IF EXISTS api_only ON public.%I',tab);
    EXECUTE format('CREATE POLICY api_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',tab);
  END LOOP;
END;
$policies$;

REVOKE ALL ON FUNCTION public.status_operations_api(uuid,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.status_operations_api(uuid,text,uuid,jsonb) TO service_role;

-- 20261222060300_status_publication.sql
CREATE OR REPLACE FUNCTION public.status_event_visible(p_incident uuid,p_maintenance uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT coalesce(bool_and(c.visible),false) FROM public.status_components c
    JOIN (
      SELECT component_id FROM public.status_incident_components WHERE incident_id=p_incident
      UNION ALL
      SELECT component_id FROM public.status_maintenance_components WHERE maintenance_id=p_maintenance
    ) links ON c.id=links.component_id;
$$;

-- Read one statement snapshot. Never return raw rows or the private revision:
-- changes to hidden components and notes must not alter the public ETag.
CREATE OR REPLACE FUNCTION public.status_public_api(p_slug text,p_section text,p_limit integer,p_cursor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  page public.status_pages;
  items jsonb;
  anchor_time timestamptz;
  anchor_position integer;
  overall text;
BEGIN
  SELECT p.* INTO page FROM public.status_pages p
    JOIN public.organizations o ON o.id=p.organization_id JOIN public.users u ON u.id=o.owner_id
    WHERE p.slug=p_slug AND p.published AND p.archived_at IS NULL
      AND u.custom_limits #> '{features,status_pages}'='true'::jsonb;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE SQLSTATE 'PT400'; END IF;

  IF p_section='summary' THEN
    SELECT CASE max(level)
      WHEN 4 THEN 'major_outage' WHEN 3 THEN 'partial_outage' WHEN 2 THEN 'degraded'
      WHEN 1 THEN 'maintenance' ELSE 'unknown' END INTO overall
    FROM (
      SELECT CASE i.severity WHEN 'critical' THEN 4 WHEN 'major' THEN 3 ELSE 2 END AS level
        FROM public.status_incidents i WHERE i.page_id=page.id AND i.visible AND i.state<>'resolved'
          AND public.status_event_visible(i.id,NULL)
      UNION ALL
      SELECT 1 FROM public.status_maintenance m WHERE m.page_id=page.id AND m.visible
        AND m.starts_at<=now() AND now()<m.ends_at AND public.status_event_visible(NULL,m.id)
    ) events;
    RETURN jsonb_build_object('name',page.name,'slug',page.slug,'color',page.color,
      'status',overall,'last_observation_at',NULL);
  ELSIF p_section='history' THEN
    RETURN jsonb_build_object('items','[]'::jsonb,'next_cursor',NULL);
  ELSIF p_section='components' THEN
    IF p_cursor IS NOT NULL THEN
      SELECT position INTO anchor_position FROM public.status_components WHERE page_id=page.id AND id=p_cursor AND visible;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT400'; END IF;
    END IF;
    SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) ORDER BY c.position,c.id) INTO items FROM (
      SELECT id,name,position FROM public.status_components WHERE page_id=page.id AND visible
        AND (p_cursor IS NULL OR (position,id)>(anchor_position,p_cursor))
        ORDER BY position,id LIMIT p_limit+1
    ) c;
  ELSIF p_section='incidents' THEN
    IF p_cursor IS NOT NULL THEN
      SELECT started_at INTO anchor_time FROM public.status_incidents
        WHERE id=p_cursor AND page_id=page.id AND visible AND public.status_event_visible(id,NULL)
          AND (resolved_at IS NULL OR resolved_at >= now()-interval '90 days');
      IF NOT FOUND THEN RAISE SQLSTATE 'PT400'; END IF;
    END IF;
    SELECT jsonb_agg(to_jsonb(event) ORDER BY started_at DESC,id DESC) INTO items FROM (
      SELECT i.id,i.title,i.state,i.severity,i.started_at,i.resolved_at,
        ARRAY(SELECT component_id FROM public.status_incident_components WHERE incident_id=i.id ORDER BY component_id) component_ids,
        (SELECT coalesce(jsonb_agg(jsonb_build_object('message',u.message,'created_at',u.created_at) ORDER BY u.sequence),'[]')
          FROM (SELECT sequence,message,created_at FROM public.status_incident_updates
            WHERE incident_id=i.id AND visible ORDER BY sequence DESC LIMIT 100) u) updates
      FROM public.status_incidents i WHERE i.page_id=page.id AND i.visible
        AND (i.resolved_at IS NULL OR i.resolved_at >= now()-interval '90 days')
        AND (p_cursor IS NULL OR (i.started_at,i.id)<(anchor_time,p_cursor))
        AND public.status_event_visible(i.id,NULL)
      ORDER BY i.started_at DESC,i.id DESC LIMIT p_limit+1
    ) event;
  ELSIF p_section='maintenance' THEN
    IF p_cursor IS NOT NULL THEN
      SELECT starts_at INTO anchor_time FROM public.status_maintenance
        WHERE id=p_cursor AND page_id=page.id AND visible AND public.status_event_visible(NULL,id)
          AND ends_at >= now()-interval '90 days' AND starts_at <= now()+interval '90 days';
      IF NOT FOUND THEN RAISE SQLSTATE 'PT400'; END IF;
    END IF;
    SELECT jsonb_agg(to_jsonb(event) ORDER BY starts_at DESC,id DESC) INTO items FROM (
      SELECT m.id,m.title,m.starts_at,m.ends_at,
        ARRAY(SELECT component_id FROM public.status_maintenance_components WHERE maintenance_id=m.id ORDER BY component_id) component_ids
      FROM public.status_maintenance m WHERE m.page_id=page.id AND m.visible
        AND m.ends_at >= now()-interval '90 days' AND m.starts_at <= now()+interval '90 days'
        AND (p_cursor IS NULL OR (m.starts_at,m.id)<(anchor_time,p_cursor))
        AND public.status_event_visible(NULL,m.id)
      ORDER BY m.starts_at DESC,m.id DESC LIMIT p_limit+1
    ) event;
  ELSE RAISE SQLSTATE 'PT400';
  END IF;
  items := coalesce(items,'[]');
  RETURN jsonb_build_object('items',items-p_limit,
    'next_cursor',CASE WHEN jsonb_array_length(items)>p_limit THEN items->(p_limit-1)->>'id' END);
END;
$$;

REVOKE ALL ON FUNCTION public.status_event_visible(uuid,uuid),
  public.status_public_api(text,text,integer,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.status_event_visible(uuid,uuid),
  public.status_public_api(text,text,integer,uuid) TO service_role;

-- 20261222070000_status_worker.sql
-- Dedicated non-login role. Provision a separate login outside migrations.
DO $role$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='wp_status_worker') THEN
    CREATE ROLE wp_status_worker NOLOGIN NOINHERIT;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='wp_status_worker'
    AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolcanlogin OR rolreplication))
    OR EXISTS (SELECT FROM pg_auth_members WHERE member='wp_status_worker'::regrole)
    THEN RAISE EXCEPTION 'Unsafe status worker role'; END IF;
END;
$role$;
CREATE SCHEMA IF NOT EXISTS wp_status;
REVOKE ALL ON SCHEMA wp_status FROM PUBLIC,anon,authenticated,service_role,wp_status_worker;
GRANT USAGE ON SCHEMA wp_status TO wp_status_worker;

ALTER TABLE public.status_monitors
  DROP CONSTRAINT IF EXISTS status_monitors_enabled_check,
  ADD COLUMN IF NOT EXISTS next_due_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS failure_threshold integer NOT NULL DEFAULT 3 CHECK (failure_threshold BETWEEN 2 AND 20),
  ADD COLUMN IF NOT EXISTS recovery_threshold integer NOT NULL DEFAULT 2 CHECK (recovery_threshold BETWEEN 2 AND 20),
  ADD COLUMN IF NOT EXISTS failures integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS recoveries integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS status_monitors_due_idx ON public.status_monitors(next_due_at,id);

CREATE TABLE IF NOT EXISTS public.status_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id uuid NOT NULL REFERENCES public.status_monitors(id) ON DELETE CASCADE,
  version integer NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  hostname text NOT NULL,
  scheduled_at timestamptz NOT NULL,
  deadline timestamptz NOT NULL,
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  lease_token uuid,
  authorized boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  UNIQUE(monitor_id,scheduled_at),
  UNIQUE(monitor_id)
);
CREATE INDEX IF NOT EXISTS status_jobs_ready_idx ON public.status_jobs(available_at,scheduled_at);
CREATE INDEX IF NOT EXISTS status_jobs_active_idx ON public.status_jobs(lease_until,organization_id,hostname);

CREATE TABLE IF NOT EXISTS public.status_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id uuid NOT NULL REFERENCES public.status_monitors(id) ON DELETE CASCADE,
  monitor_version integer NOT NULL,
  interval_seconds integer NOT NULL CHECK (interval_seconds IN (30,60,300)),
  scheduled_at timestamptz NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  outcome text NOT NULL CHECK (outcome IN ('ok','unexpected_code','timeout','connection','tls','oversize',
    'unverified','blocked','dns','worker','missed')),
  http_code integer CHECK (http_code BETWEEN 100 AND 599),
  latency_ms integer CHECK (latency_ms BETWEEN 0 AND 60000),
  maintenance boolean NOT NULL DEFAULT false,
  slots integer NOT NULL DEFAULT 1 CHECK (slots>0 AND (slots=1 OR outcome='missed')),
  UNIQUE(monitor_id,scheduled_at)
);
CREATE INDEX IF NOT EXISTS status_checks_time_idx ON public.status_checks(scheduled_at);
CREATE INDEX IF NOT EXISTS status_checks_gaps_idx ON public.status_checks(observed_at)
  WHERE outcome IN ('worker','missed','blocked','dns','unverified');
DO $access$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['status_jobs','status_checks'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role, wp_status_worker',tab);
    EXECUTE format('GRANT SELECT ON public.%I TO service_role',tab);
    EXECUTE format('DROP POLICY IF EXISTS api_read ON public.%I',tab);
    EXECUTE format('CREATE POLICY api_read ON public.%I FOR SELECT TO service_role USING (true)',tab);
  END LOOP;
END;
$access$;

CREATE OR REPLACE FUNCTION wp_status.snapshot_monitor()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  SELECT version,interval_seconds INTO STRICT NEW.monitor_version,NEW.interval_seconds
    FROM public.status_monitors WHERE id=NEW.monitor_id FOR UPDATE;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER status_snapshot_monitor BEFORE INSERT ON public.status_checks
  FOR EACH ROW EXECUTE FUNCTION wp_status.snapshot_monitor();
REVOKE ALL ON FUNCTION wp_status.snapshot_monitor() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION wp_status.health()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT jsonb_build_object('pending',count(*),'leased',count(*) FILTER (WHERE lease_until>now()),
    'oldest_seconds',coalesce(extract(epoch FROM now()-min(scheduled_at)),0),
    'gaps_last_minute',(SELECT coalesce(sum(slots),0) FROM public.status_checks
      WHERE outcome IN ('worker','missed','blocked','dns','unverified') AND observed_at>now()-interval '1 minute'))
  FROM public.status_jobs;
$$;
REVOKE ALL ON FUNCTION wp_status.health() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION wp_status.health() TO wp_status_worker;

-- 20261222070100_status_scheduler.sql
-- Worker-only definer functions. No table rights, customer session or service key.
CREATE OR REPLACE FUNCTION wp_status.eligible(mid uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT EXISTS (
    SELECT FROM public.status_monitors m
    JOIN public.status_pages p ON p.id=m.page_id AND p.archived_at IS NULL
    JOIN public.organizations o ON o.id=p.organization_id
    JOIN public.users u ON u.id=o.owner_id
    WHERE m.id=mid AND u.custom_limits #> '{features,status_pages}'='true'::jsonb
      AND u.custom_limits #> '{status,minInterval}' IN ('30','60','300')
      AND m.interval_seconds >= (u.custom_limits #>> '{status,minInterval}')::integer
      AND jsonb_typeof(u.custom_limits #> '{status,monitors}')='number'
      AND (SELECT count(*) FROM public.status_monitors x JOIN public.status_pages y ON x.page_id=y.id
        WHERE y.organization_id=o.id AND y.archived_at IS NULL) <= (u.custom_limits #>> '{status,monitors}')::numeric
      AND greatest(m.verified_until,m.challenge_expires_at)>statement_timestamp()
  );
$$;

CREATE OR REPLACE FUNCTION wp_status.invalidate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.version<>OLD.version THEN
    DELETE FROM public.status_jobs WHERE monitor_id=OLD.id;
    NEW.next_due_at := clock_timestamp();
    NEW.failures := 0;
    NEW.recoveries := 0;
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER status_invalidate BEFORE UPDATE OF version ON public.status_monitors
  FOR EACH ROW EXECUTE FUNCTION wp_status.invalidate();

CREATE OR REPLACE FUNCTION wp_status.schedule()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  item record;
  at_time timestamptz := clock_timestamp();
  skipped integer;
  slot timestamptz;
  total integer := 0;
BEGIN
  -- Expire abandoned work before advancing the same monitor.
  FOR item IN SELECT j.* FROM public.status_jobs j JOIN public.status_monitors m ON j.monitor_id=m.id
    WHERE j.deadline<=at_time OR (j.lease_until<=at_time AND j.attempts>=3)
    ORDER BY j.deadline LIMIT 64 FOR UPDATE OF m,j SKIP LOCKED
  LOOP
    INSERT INTO public.status_checks(monitor_id,scheduled_at,outcome) VALUES(item.monitor_id,item.scheduled_at,'worker');
    DELETE FROM public.status_jobs WHERE id=item.id;
  END LOOP;
  FOR item IN SELECT m.*,p.organization_id FROM public.status_monitors m JOIN public.status_pages p ON m.page_id=p.id
    WHERE m.next_due_at<=at_time AND p.archived_at IS NULL AND wp_status.eligible(m.id)
      AND NOT EXISTS(SELECT FROM public.status_jobs WHERE monitor_id=m.id)
    ORDER BY m.next_due_at,m.id LIMIT 64 FOR UPDATE OF m SKIP LOCKED
  LOOP
    skipped := floor(extract(epoch FROM at_time-item.next_due_at)/item.interval_seconds)::integer;
    slot := item.next_due_at+make_interval(secs=>skipped*item.interval_seconds);
    IF skipped>0 THEN
      INSERT INTO public.status_checks(monitor_id,scheduled_at,outcome,slots)
        VALUES(item.id,item.next_due_at,'missed',skipped);
    END IF;
    INSERT INTO public.status_jobs(monitor_id,version,organization_id,hostname,scheduled_at,deadline)
      VALUES(item.id,item.version,item.organization_id,split_part(item.target_url,'/',3),slot,
        slot+make_interval(secs=>item.interval_seconds));
    UPDATE public.status_monitors SET next_due_at=slot+make_interval(secs=>item.interval_seconds) WHERE id=item.id;
    total := total+1;
  END LOOP;
  RETURN total;
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.claim()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  job public.status_jobs;
  at_time timestamptz;
BEGIN
  -- Serialize only the global capacity decision, never network I/O.
  PERFORM pg_advisory_xact_lock(82119,2);
  at_time := clock_timestamp();
  IF (SELECT count(*) FROM public.status_jobs WHERE lease_until>at_time)>=12 THEN RETURN NULL; END IF;
  SELECT j.* INTO job FROM public.status_jobs j JOIN public.status_monitors m ON m.id=j.monitor_id
    WHERE j.available_at<=at_time AND j.deadline>at_time AND j.attempts<3
      AND (j.lease_until IS NULL OR j.lease_until<=at_time) AND j.version=m.version
      AND (SELECT count(*) FROM public.status_jobs a WHERE a.lease_until>at_time AND a.hostname=j.hostname)<2
      AND (SELECT count(*) FROM public.status_jobs a WHERE a.lease_until>at_time AND a.organization_id=j.organization_id)<4
      AND wp_status.eligible(m.id)
    ORDER BY j.scheduled_at,j.id LIMIT 1 FOR UPDATE OF m,j SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.status_jobs SET lease_token=gen_random_uuid(),authorized=false,attempts=attempts+1,
    lease_until=least(deadline,at_time+interval '18 seconds') WHERE id=job.id RETURNING * INTO job;
  RETURN (SELECT jsonb_build_object('id',job.id,'token',job.lease_token,
    'budget',floor(extract(epoch FROM job.lease_until-clock_timestamp())*1000),
    'url',m.target_url,'challenge',m.challenge,'timeout',m.timeout_ms,'expected',m.expected_code)
    FROM public.status_monitors m WHERE m.id=job.monitor_id);
END;
$$;

-- Fence the dial against lease loss, edits and revocation during DNS resolution.
CREATE OR REPLACE FUNCTION wp_status.authorize(jid uuid, token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE job public.status_jobs;
BEGIN
  SELECT j.* INTO job FROM public.status_jobs j JOIN public.status_monitors m ON m.id=j.monitor_id
    WHERE j.id=jid AND j.lease_token=token AND m.version=j.version AND NOT j.authorized FOR UPDATE OF m,j;
  IF NOT FOUND OR job.lease_until<=clock_timestamp() OR NOT wp_status.eligible(job.monitor_id) THEN RETURN false; END IF;
  UPDATE public.status_jobs SET authorized=true WHERE id=jid;
  UPDATE public.status_monitors SET enabled=true,verified_until=clock_timestamp()+interval '1 hour'
    WHERE id=job.monitor_id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.complete(jid uuid, token uuid, result text, code integer, latency integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  job public.status_jobs;
  at_time timestamptz;
BEGIN
  SELECT j.* INTO job FROM public.status_jobs j JOIN public.status_monitors m ON m.id=j.monitor_id
    WHERE j.id=jid AND j.lease_token=token AND m.version=j.version FOR UPDATE OF m,j;
  at_time := clock_timestamp();
  IF NOT FOUND OR job.lease_until<=at_time OR NOT wp_status.eligible(job.monitor_id) THEN RETURN false; END IF;
  IF result='worker' AND job.attempts<3 AND at_time+interval '3 seconds'<job.deadline THEN
    UPDATE public.status_jobs SET lease_until=NULL,lease_token=NULL,
      available_at=at_time+make_interval(secs=>job.attempts+random()) WHERE id=job.id;
    RETURN true;
  END IF;
  IF result='missed' THEN RAISE SQLSTATE 'PT400'; END IF;
  IF result IN ('dns','blocked','unverified') THEN
    UPDATE public.status_monitors SET enabled=false, verified_until=NULL WHERE id=job.monitor_id;
  ELSIF result<>'worker' THEN
    IF NOT job.authorized THEN RETURN false; END IF;
    IF result IN ('ok','unexpected_code') AND (code IS NULL OR (result='ok') IS DISTINCT FROM
      (SELECT expected_code=code FROM public.status_monitors WHERE id=job.monitor_id)) THEN RAISE SQLSTATE 'PT400'; END IF;
  END IF;
  INSERT INTO public.status_checks(monitor_id,scheduled_at,outcome,http_code,latency_ms)
    VALUES(job.monitor_id,job.scheduled_at,result,code,latency);
  DELETE FROM public.status_jobs WHERE id=job.id;
  RETURN true;
END;
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wp_status FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION wp_status.schedule(),wp_status.claim(),wp_status.authorize(uuid,uuid),
  wp_status.complete(uuid,uuid,text,integer,integer) TO wp_status_worker;

-- 20261222070200_status_check_history.sql
CREATE OR REPLACE FUNCTION public.status_checks_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  page uuid;
  size integer := coalesce((p_data->>'limit')::integer,50);
  cursor_id uuid := (p_data->>'cursor')::uuid;
  anchor timestamptz;
  items jsonb;
BEGIN
  IF p_action IS DISTINCT FROM 'monitor.checks' OR size NOT BETWEEN 1 AND 100 THEN RAISE SQLSTATE 'PT400'; END IF;
  SELECT page_id INTO page FROM public.status_monitors WHERE id=p_id;
  PERFORM public.status_access(p_actor,NULL,page,true);
  IF cursor_id IS NOT NULL THEN
    SELECT scheduled_at INTO anchor FROM public.status_checks WHERE id=cursor_id AND monitor_id=p_id;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT400'; END IF;
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY scheduled_at DESC),'[]') INTO items FROM (
    SELECT id, monitor_version, interval_seconds, scheduled_at, observed_at, outcome, http_code, latency_ms, maintenance, slots
    FROM public.status_checks WHERE monitor_id=p_id AND (anchor IS NULL OR scheduled_at<anchor)
    ORDER BY scheduled_at DESC LIMIT size+1
  ) c;
  RETURN jsonb_build_object('items',items-size,'next_cursor',
    CASE WHEN jsonb_array_length(items)>size THEN items->(size-1)->>'id' END);
END;
$$;
REVOKE ALL ON FUNCTION public.status_checks_api(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_checks_api(uuid,text,uuid,jsonb) TO service_role;

-- 20261222070300_status_detection.sql
-- Automatic incidents start private. Changing targets or removing a monitor
-- leaves prior timelines with the operator instead of resolving an unrelated fault.
ALTER TABLE public.status_incidents ADD COLUMN IF NOT EXISTS automatic_monitor_id uuid
  REFERENCES public.status_monitors(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS status_active_fault_idx ON public.status_incidents(automatic_monitor_id)
  WHERE automatic_monitor_id IS NOT NULL AND resolved_at IS NULL;

CREATE OR REPLACE FUNCTION wp_status.detach_fault()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.target_url<>OLD.target_url THEN
    UPDATE public.status_incidents SET automatic_monitor_id=NULL
      WHERE automatic_monitor_id=OLD.id AND resolved_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER status_detach BEFORE UPDATE OF target_url ON public.status_monitors
  FOR EACH ROW EXECUTE FUNCTION wp_status.detach_fault();

-- Freeze maintenance at acceptance. Windows added after a scheduled slot
-- cannot backdate downtime exclusions.
ALTER TABLE public.status_maintenance ADD COLUMN IF NOT EXISTS declared_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.status_maintenance_components ADD COLUMN IF NOT EXISTS declared_at timestamptz NOT NULL DEFAULT now();
CREATE OR REPLACE FUNCTION wp_status.declare_window()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF (OLD.starts_at,OLD.ends_at) IS DISTINCT FROM (NEW.starts_at,NEW.ends_at) THEN
    NEW.declared_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER status_window_edit BEFORE UPDATE ON public.status_maintenance
  FOR EACH ROW EXECUTE FUNCTION wp_status.declare_window();

CREATE OR REPLACE FUNCTION wp_status.classify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  m public.status_monitors;
  fault uuid;
BEGIN
  SELECT * INTO STRICT m FROM public.status_monitors WHERE id=NEW.monitor_id FOR UPDATE;
  NEW.maintenance := EXISTS (
    SELECT FROM public.status_maintenance_components c
    JOIN public.status_maintenance w ON w.id=c.maintenance_id
    WHERE c.component_id=m.component_id AND w.starts_at<=NEW.scheduled_at AND NEW.scheduled_at<w.ends_at
      AND greatest(c.declared_at,w.declared_at)<=NEW.scheduled_at
  );
  IF EXISTS(SELECT FROM public.status_checks WHERE monitor_id=m.id AND scheduled_at>=NEW.scheduled_at)
    THEN RETURN NEW; END IF;
  IF NEW.maintenance OR NEW.outcome IN ('worker','missed','dns','unverified','blocked') THEN
    m.failures:=0;
    m.recoveries:=0;
  ELSIF NEW.outcome='ok' THEN
    m.failures:=0;
    m.recoveries:=least(m.recovery_threshold,m.recoveries+1);
  ELSE
    m.failures:=least(m.failure_threshold,m.failures+1);
    m.recoveries:=0;
  END IF;
  UPDATE public.status_monitors SET failures=m.failures,recoveries=m.recoveries WHERE id=m.id;

  IF m.failures=m.failure_threshold THEN
    INSERT INTO public.status_incidents(page_id,title,severity,automatic_monitor_id,started_at)
      VALUES(m.page_id,'Service check failure','major',m.id,NEW.observed_at)
      ON CONFLICT DO NOTHING RETURNING id INTO fault;
    IF fault IS NOT NULL THEN
      INSERT INTO public.status_incident_components(page_id,incident_id,component_id)
        VALUES(m.page_id,fault,m.component_id);
    END IF;
  ELSIF m.recoveries=m.recovery_threshold THEN
    UPDATE public.status_incidents SET state='resolved',resolved_at=greatest(started_at,NEW.observed_at)
      WHERE automatic_monitor_id=m.id AND resolved_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER status_classify BEFORE INSERT ON public.status_checks
  FOR EACH ROW EXECUTE FUNCTION wp_status.classify();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wp_status FROM PUBLIC,anon,authenticated,service_role;

-- Use the original actor checks, quota lock, version bump and audit transaction.
CREATE OR REPLACE FUNCTION public.status_configure_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  result := public.status_monitors_api(p_actor,p_action,p_id,p_data);
  IF p_action IN ('monitor.create','monitor.edit') AND p_data ?| ARRAY['failureThreshold','recoveryThreshold'] THEN
    UPDATE public.status_monitors m SET
      failure_threshold=coalesce((p_data->>'failureThreshold')::integer,m.failure_threshold),
      recovery_threshold=coalesce((p_data->>'recoveryThreshold')::integer,m.recovery_threshold)
      WHERE m.id=(result->>'id')::uuid RETURNING to_jsonb(m) INTO result;
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.status_configure_api(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_configure_api(uuid,text,uuid,jsonb) TO service_role;

-- 20261222070400_status_aggregates.sql
CREATE TABLE IF NOT EXISTS public.status_hourly_aggregates (
  monitor_id uuid NOT NULL REFERENCES public.status_monitors(id) ON DELETE CASCADE,
  bucket timestamptz NOT NULL,
  successes bigint NOT NULL CHECK (successes>=0),
  completed bigint NOT NULL CHECK (completed>=successes),
  adjusted_successes bigint NOT NULL CHECK (adjusted_successes BETWEEN 0 AND successes),
  adjusted_completed bigint NOT NULL CHECK (adjusted_completed BETWEEN adjusted_successes AND completed),
  missing bigint NOT NULL CHECK (missing>=0),
  PRIMARY KEY(monitor_id,bucket)
);
CREATE INDEX IF NOT EXISTS status_hourly_aggregates_age_idx ON public.status_hourly_aggregates(bucket);
CREATE TABLE IF NOT EXISTS public.status_daily_aggregates (
  monitor_id uuid NOT NULL REFERENCES public.status_monitors(id) ON DELETE CASCADE,
  bucket timestamptz NOT NULL,
  successes bigint NOT NULL CHECK (successes>=0),
  completed bigint NOT NULL CHECK (completed>=successes),
  adjusted_successes bigint NOT NULL CHECK (adjusted_successes BETWEEN 0 AND successes),
  adjusted_completed bigint NOT NULL CHECK (adjusted_completed BETWEEN adjusted_successes AND completed),
  missing bigint NOT NULL CHECK (missing>=0),
  PRIMARY KEY(monitor_id,bucket)
);
CREATE INDEX IF NOT EXISTS status_daily_aggregates_age_idx ON public.status_daily_aggregates(bucket);
DO $access$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['status_hourly_aggregates','status_daily_aggregates'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role, wp_status_worker',tab);
    EXECUTE format('GRANT SELECT ON public.%I TO service_role',tab);
    EXECUTE format('DROP POLICY IF EXISTS api_read ON public.%I',tab);
    EXECUTE format('CREATE POLICY api_read ON public.%I FOR SELECT TO service_role USING (true)',tab);
  END LOOP;
END;
$access$;

-- The unique accepted slot is the idempotency key. Both counters and the
-- retention marker commit or roll back with the check, including split gaps.
ALTER TABLE public.status_checks ADD COLUMN IF NOT EXISTS aggregated boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION wp_status.rollup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  step integer := NEW.interval_seconds;
  part timestamptz := NEW.scheduled_at;
  remaining integer := NEW.slots;
  n integer;
  good integer := (NEW.outcome='ok')::integer;
  total integer := (NEW.outcome IN ('ok','unexpected_code','connection','tls','timeout','oversize'))::integer;
  adj_good integer := CASE WHEN NEW.maintenance THEN 0 ELSE good END;
  adj_total integer := CASE WHEN NEW.maintenance THEN 0 ELSE total END;
BEGIN
  WHILE remaining>0 LOOP
    n := least(remaining,ceil(extract(epoch FROM date_trunc('hour',part,'UTC')+interval '1 hour'-part)/step)::integer);
    INSERT INTO public.status_hourly_aggregates AS a
      VALUES(NEW.monitor_id,date_trunc('hour',part,'UTC'),good,total,adj_good,adj_total,n-total)
    ON CONFLICT (monitor_id,bucket) DO UPDATE SET
      successes=a.successes+excluded.successes,completed=a.completed+excluded.completed,
      adjusted_successes=a.adjusted_successes+excluded.adjusted_successes,
      adjusted_completed=a.adjusted_completed+excluded.adjusted_completed, missing=a.missing+excluded.missing;
    INSERT INTO public.status_daily_aggregates AS a
      VALUES(NEW.monitor_id,date_trunc('day',part,'UTC'),good,total,adj_good,adj_total,n-total)
    ON CONFLICT (monitor_id,bucket) DO UPDATE SET
      successes=a.successes+excluded.successes,completed=a.completed+excluded.completed,
      adjusted_successes=a.adjusted_successes+excluded.adjusted_successes,
      adjusted_completed=a.adjusted_completed+excluded.adjusted_completed, missing=a.missing+excluded.missing;
    remaining := remaining-n;
    part := part+make_interval(secs=>n*step);
  END LOOP;
  UPDATE public.status_checks SET aggregated=true WHERE id=NEW.id;
  RETURN NULL;
END;
$$;
CREATE OR REPLACE TRIGGER status_rollup AFTER INSERT ON public.status_checks
  FOR EACH ROW EXECUTE FUNCTION wp_status.rollup();

CREATE OR REPLACE FUNCTION wp_status.cleanup()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  removed integer;
  boundary timestamptz := date_trunc('day',now(),'UTC')-interval '2184 hours';
BEGIN
  IF NOT pg_try_advisory_xact_lock(82119,3) THEN RETURN 0; END IF;
  DELETE FROM public.status_checks WHERE id IN (
    SELECT id FROM public.status_checks WHERE scheduled_at<now()-interval '720 hours' AND aggregated
    ORDER BY scheduled_at LIMIT 500 FOR UPDATE SKIP LOCKED
  );
  GET DIAGNOSTICS removed = ROW_COUNT;
  DELETE FROM public.status_hourly_aggregates WHERE (monitor_id,bucket) IN (
    SELECT monitor_id,bucket FROM public.status_hourly_aggregates WHERE bucket<boundary ORDER BY bucket LIMIT 500
  );
  DELETE FROM public.status_daily_aggregates WHERE (monitor_id,bucket) IN (
    SELECT monitor_id,bucket FROM public.status_daily_aggregates WHERE bucket<boundary ORDER BY bucket LIMIT 500
  );
  RETURN removed;
END;
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wp_status FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION wp_status.cleanup() TO wp_status_worker;

-- Reuse the published-only gate and incident precedence in the same snapshot.
CREATE OR REPLACE FUNCTION public.status_snapshot(p_slug text,p_section text,p_limit integer,p_cursor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE
  result jsonb := public.status_public_api(p_slug,p_section,p_limit,p_cursor);
  page uuid;
  history jsonb;
  latest timestamptz;
  healthy boolean;
BEGIN
  IF p_section NOT IN ('summary','history') THEN RETURN result; END IF;
  SELECT id INTO STRICT page FROM public.status_pages WHERE slug=p_slug AND published AND archived_at IS NULL;
  IF p_section='summary' THEN
    SELECT max(r.observed_at) FILTER (WHERE r.outcome IN ('ok','unexpected_code','connection','tls','timeout','oversize')),
      bool_and(coalesce(r.outcome='ok' AND m.enabled AND m.verified_until>now()
        AND r.scheduled_at BETWEEN now()-make_interval(secs=>2*m.interval_seconds) AND now(),false))
      INTO latest,healthy
    FROM public.status_components c LEFT JOIN public.status_monitors m ON m.component_id=c.id
    LEFT JOIN LATERAL (
      SELECT observed_at,scheduled_at,outcome FROM public.status_checks
        WHERE monitor_id=m.id AND monitor_version=m.version ORDER BY scheduled_at DESC LIMIT 1
    ) r ON true WHERE c.visible AND c.page_id=page;
    IF healthy AND result->>'status'='unknown' THEN result:=result||'{"status":"operational"}'::jsonb; END IF;
    RETURN result||jsonb_build_object('last_observation_at',latest);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'date',(bucket AT TIME ZONE 'UTC')::date,
      'successes',good,'completed',total,'missing',missing,
      'adjusted_successes',adjusted_good,'adjusted_completed',adjusted_total,
      'raw_uptime',round(100.0*good/nullif(total,0),4),
      'adjusted_uptime',round(100.0*adjusted_good/nullif(adjusted_total,0),4)
    ) ORDER BY bucket DESC),'[]') INTO history FROM (
    SELECT a.bucket,sum(a.successes) good,sum(a.completed) total,sum(a.missing) missing,
      sum(a.adjusted_successes) adjusted_good,sum(a.adjusted_completed) adjusted_total
    FROM public.status_daily_aggregates a JOIN public.status_monitors m ON m.id=a.monitor_id
    JOIN public.status_components c ON c.id=m.component_id
    WHERE c.page_id=page AND c.visible AND a.bucket>=date_trunc('day',now(),'UTC')-interval '2136 hours'
      AND a.bucket<=now() GROUP BY a.bucket
  ) days;
  RETURN jsonb_build_object('items',history,'next_cursor',NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.status_snapshot(text,text,integer,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_snapshot(text,text,integer,uuid) TO service_role;

-- 20261222080000_status_website.sql
-- Same publication gate and statement snapshot for metadata, health and timelines.
ALTER TABLE public.status_pages ADD COLUMN IF NOT EXISTS monogram text
  CHECK (monogram ~ '^[A-Z0-9]{1,3}$');

CREATE OR REPLACE FUNCTION public.status_site(p_slug text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE
  summary jsonb := public.status_snapshot(p_slug,'summary',25,NULL);
  components jsonb := public.status_public_api(p_slug,'components',50,(p_data->>'components')::uuid);
  page public.status_pages;
  items jsonb;
  stale boolean;
BEGIN
  SELECT * INTO STRICT page FROM public.status_pages WHERE slug=p_slug AND published AND archived_at IS NULL;
  WITH readings AS (
    SELECT c.id, c.name, c.position,
      max(r.observed_at) FILTER (WHERE r.outcome IN ('ok','unexpected_code','connection','tls','timeout','oversize')) AS observed,
      bool_or(coalesce(r.scheduled_at<now()-make_interval(secs=>2*m.interval_seconds),false)) AS outdated,
      bool_and(coalesce(m.enabled AND m.verified_until>now() AND r.outcome='ok'
        AND r.scheduled_at BETWEEN now()-make_interval(secs=>2*m.interval_seconds) AND now(),false)) AS healthy
    FROM public.status_components c LEFT JOIN public.status_monitors m ON c.id=m.component_id
    LEFT JOIN LATERAL (
      SELECT scheduled_at,observed_at,outcome FROM public.status_checks
        WHERE monitor_id=m.id AND monitor_version=m.version ORDER BY scheduled_at DESC LIMIT 1
    ) r ON true
    WHERE c.page_id=page.id AND c.visible GROUP BY c.id
  ), levels AS (
    SELECT r.*,
      (SELECT max(CASE i.severity WHEN 'critical' THEN 4 WHEN 'major' THEN 3 ELSE 2 END)
        FROM public.status_incident_components l JOIN public.status_incidents i ON i.id=l.incident_id
        WHERE l.component_id=r.id AND i.visible AND i.resolved_at IS NULL AND public.status_event_visible(i.id,NULL)) AS severity,
      EXISTS (SELECT FROM public.status_maintenance_components l JOIN public.status_maintenance w ON w.id=l.maintenance_id
        WHERE l.component_id=r.id AND w.visible AND w.starts_at<=now() AND w.ends_at>now()
          AND public.status_event_visible(NULL,w.id)) AS planned
    FROM readings r
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'last_observation_at',observed,'stale',outdated,
    'status',CASE WHEN severity=4 THEN 'major_outage' WHEN severity=3 THEN 'partial_outage'
      WHEN severity=2 THEN 'degraded' WHEN planned THEN 'maintenance' WHEN healthy THEN 'operational' ELSE 'unknown' END)
    ORDER BY position,id) FILTER (WHERE id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(components->'items') x)),'[]'),
    coalesce(bool_or(outdated),false) INTO items,stale FROM levels;
  RETURN jsonb_build_object(
    'summary',summary||jsonb_build_object('monogram',page.monogram,'stale',stale),
    'components',components||jsonb_build_object('items',items),
    'history',public.status_snapshot(p_slug,'history',90,NULL)->'items',
    'incidents',public.status_public_api(p_slug,'incidents',10,(p_data->>'incidents')::uuid),
    'maintenance',public.status_public_api(p_slug,'maintenance',20,(p_data->>'maintenance')::uuid)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.status_site(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_site(text,jsonb) TO service_role;

-- Only active, enabled organizations. Never return the owner's policy object.
CREATE OR REPLACE FUNCTION public.status_workspaces(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'role',m.role,
    'intervals',CASE u.custom_limits #> '{status,minInterval}'
      WHEN '30'::jsonb THEN '[30,60,300]'::jsonb WHEN '60'::jsonb THEN '[60,300]'::jsonb
      WHEN '300'::jsonb THEN '[300]'::jsonb ELSE '[]'::jsonb END) ORDER BY o.name,o.id),'[]')
    FROM public.organizations o JOIN public.organization_members m ON m.organization_id=o.id
    JOIN public.users u ON u.id=o.owner_id
    WHERE p_action='workspace.list' AND m.user_id=p_actor AND m.status='active'
      AND (m.role<>'owner' OR o.owner_id=p_actor)
      AND u.custom_limits #> '{features,status_pages}'='true'::jsonb;
$$;

CREATE OR REPLACE FUNCTION public.status_branding(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  result:=public.status_pages_api(p_actor,p_action,p_id,p_data);
  IF p_action IN ('page.create','page.edit') AND p_data ? 'monogram' THEN
    UPDATE public.status_pages AS p SET monogram=nullif(p_data->>'monogram','')
      WHERE id=(result->>'id')::uuid RETURNING to_jsonb(p) INTO result;
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.status_workspaces(uuid,text,uuid,jsonb),public.status_branding(uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_workspaces(uuid,text,uuid,jsonb),public.status_branding(uuid,text,uuid,jsonb)
  TO service_role;

-- Phase 5 platform delivery migrations
-- Cloud only. The dispatcher can execute narrowly scoped functions, never scan addresses.
DO $role$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='wp_status_dispatch') THEN
    CREATE ROLE wp_status_dispatch NOLOGIN NOINHERIT;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='wp_status_dispatch' AND
    (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolcanlogin OR rolreplication))
    OR EXISTS (SELECT FROM pg_auth_members WHERE member='wp_status_dispatch'::regrole)
    THEN RAISE EXCEPTION 'Unsafe delivery role'; END IF;
END;
$role$;
GRANT USAGE ON SCHEMA wp_status TO wp_status_dispatch;

ALTER TABLE public.status_pages ADD COLUMN IF NOT EXISTS subscriptions boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.status_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK(channel IN ('email','webhook')),
  address_key text NOT NULL CHECK(address_key ~ '^[a-f0-9]{64}$'),
  masked text NOT NULL CHECK(length(masked) BETWEEN 1 AND 255),
  envelope text NOT NULL CHECK(length(envelope) BETWEEN 50 AND 8192),
  generation uuid NOT NULL DEFAULT gen_random_uuid(),
  verify_digest text UNIQUE CHECK(verify_digest ~ '^[a-f0-9]{64}$'),
  unsubscribe_digest text UNIQUE CHECK(unsubscribe_digest ~ '^[a-f0-9]{64}$'),
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz,
  verified_at timestamptz,
  revoked_at timestamptz,
  maintenance boolean NOT NULL DEFAULT true,
  updates boolean NOT NULL DEFAULT true,
  UNIQUE(page_id,channel,address_key),
  UNIQUE(page_id,id,channel)
);
CREATE TABLE IF NOT EXISTS public.status_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL,
  subscriber_id uuid NOT NULL,
  generation uuid NOT NULL,
  channel text NOT NULL,
  event_key text NOT NULL CHECK(length(event_key) BETWEEN 1 AND 180),
  kind text NOT NULL CHECK(kind IN ('confirmation','opened','update','recovery','maintenance','postmortem')),
  source_id uuid NOT NULL,
  sequence integer,
  revision text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','retry','delivered','failed','review','cancelled')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 4),
  next_attempt timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  outcome text CHECK(outcome IN ('accepted','temporary','rejected','uncertain','withdrawn','expired')),
  UNIQUE(page_id,event_key,subscriber_id,channel),
  FOREIGN KEY(page_id,subscriber_id,channel) REFERENCES public.status_subscribers(page_id,id,channel) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS status_delivery_due ON public.status_notifications(next_attempt,created_at)
  WHERE state IN ('pending','retry');
CREATE INDEX IF NOT EXISTS status_delivery_inflight ON public.status_notifications(lease_until) WHERE state='sending';
CREATE INDEX IF NOT EXISTS status_delivery_recipient ON public.status_notifications(subscriber_id,state);
CREATE INDEX IF NOT EXISTS status_delivery_admin ON public.status_notifications(page_id,created_at DESC);

DO $permissions$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['status_subscribers','status_notifications'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role, wp_status_worker, wp_status_dispatch',tab);
    IF NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename=tab AND policyname='owner_only') THEN
      EXECUTE format('CREATE POLICY owner_only ON public.%I FOR ALL TO CURRENT_USER USING (true) WITH CHECK (true)',tab);
    END IF;
  END LOOP;
END;
$permissions$;

-- Consent changes cancel unsent work in the same transaction.
ALTER TABLE public.status_subscribers ADD COLUMN IF NOT EXISTS consent_slug text;
CREATE OR REPLACE FUNCTION wp_status.withdraw() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.status_notifications SET state='cancelled',outcome='withdrawn'
    WHERE subscriber_id=NEW.id AND state IN ('pending','retry')
      AND (NEW.revoked_at IS NOT NULL OR generation<>NEW.generation OR kind='confirmation');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION wp_status.withdraw() FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE TRIGGER status_withdraw AFTER UPDATE OF generation,revoked_at,verified_at
  ON public.status_subscribers FOR EACH ROW EXECUTE FUNCTION wp_status.withdraw();

CREATE OR REPLACE FUNCTION public.status_consent(p_slug text,p_action text,p_data jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  page uuid;
  recipient public.status_subscribers;
  stamp timestamptz:=clock_timestamp();
  fingerprint text;
BEGIN
  -- Possession permits revocation even after publication, ownership policy or slug changes.
  IF p_action='unsubscribe' THEN
    UPDATE public.status_subscribers SET revoked_at=stamp,verify_digest=NULL,unsubscribe_digest=NULL
      WHERE unsubscribe_digest=p_data->>'digest' AND consent_slug=p_slug AND revoked_at IS NULL AND channel='email';
    RETURN true;
  END IF;
  SELECT p.id INTO page FROM public.status_pages p JOIN public.organizations o ON o.id=p.organization_id
    JOIN public.users u ON u.id=o.owner_id WHERE p.slug=p_slug AND p.published AND p.archived_at IS NULL
    AND p.subscriptions AND u.custom_limits #> '{features,status_pages}'='true'::jsonb FOR UPDATE OF p;
  IF NOT FOUND THEN RETURN true; END IF;
  IF p_action='verify' THEN
    UPDATE public.status_subscribers SET verified_at=stamp,verify_digest=NULL,expires_at=NULL
      WHERE page_id=page AND channel='email' AND verified_at IS NULL AND revoked_at IS NULL
        AND verify_digest=p_data->>'digest' AND expires_at>stamp;
    RETURN true;
  END IF;
  IF p_action<>'subscribe' THEN RAISE SQLSTATE 'PT400'; END IF;
  fingerprint:=encode(sha256(convert_to(page::text||':'||(p_data->>'addressKey'),'UTF8')),'hex');
  INSERT INTO public.status_subscribers AS s(page_id,consent_slug,channel,address_key,masked,envelope,generation,
    verify_digest,unsubscribe_digest,requested_at,expires_at,maintenance,updates)
    VALUES(page,p_slug,'email',fingerprint,p_data->>'masked',p_data->>'envelope',(p_data->>'generation')::uuid,
      p_data->>'verify',p_data->>'unsubscribe',stamp,stamp+interval '30 minutes',
      (p_data->>'maintenance')::boolean,(p_data->>'updates')::boolean)
    ON CONFLICT(page_id,channel,address_key) DO UPDATE SET
      generation=excluded.generation,consent_slug=p_slug,envelope=excluded.envelope,verify_digest=excluded.verify_digest,
      unsubscribe_digest=excluded.unsubscribe_digest,requested_at=stamp,expires_at=excluded.expires_at,
      maintenance=excluded.maintenance,updates=excluded.updates,verified_at=NULL,revoked_at=NULL
    WHERE (s.revoked_at IS NOT NULL OR s.verified_at IS NULL AND s.expires_at<=stamp)
      AND s.requested_at<stamp-interval '10 minutes'
    RETURNING * INTO recipient;
  IF FOUND THEN
    INSERT INTO public.status_notifications(page_id,subscriber_id,generation,channel,event_key,kind,source_id,revision)
      VALUES(page,recipient.id,recipient.generation,'email','confirmation:'||recipient.generation,
        'confirmation',recipient.id,recipient.generation::text);
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.status_consent(text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_consent(text,text,jsonb) TO service_role;

-- Project only approved, currently visible text. Never store a copy of private records in jobs.
ALTER TABLE public.status_incident_updates ADD COLUMN IF NOT EXISTS postmortem boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION wp_status.message(kind text,source uuid,seq integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
BEGIN
  IF kind='maintenance' THEN
    RETURN (SELECT jsonb_build_object('title',m.title,'start',m.starts_at,'end',m.ends_at)
      FROM public.status_maintenance m WHERE id=source AND visible AND ends_at>now() AND starts_at<=now()+interval '90 days'
        AND public.status_event_visible(NULL,id));
  END IF;
  RETURN (SELECT jsonb_strip_nulls(jsonb_build_object('title',i.title,'message',u.message))
    FROM public.status_incidents i LEFT JOIN public.status_incident_updates u
      ON u.incident_id=i.id AND u.sequence=seq AND u.visible
    WHERE i.id=source AND i.visible AND public.status_event_visible(i.id,NULL)
      AND (kind='opened' OR kind='recovery' AND i.resolved_at IS NOT NULL
        OR kind IN ('update','postmortem') AND u.message IS NOT NULL));
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE page uuid; source uuid; event_kind text; seq integer; body jsonb; fingerprint text; identity_key text;
BEGIN
  IF TG_TABLE_NAME='status_incident_updates' THEN
    IF NOT NEW.visible THEN RETURN NULL; END IF;
    source:=NEW.incident_id;
    SELECT page_id INTO page FROM public.status_incidents WHERE id=source;
    seq:=NEW.sequence;
    event_kind:=CASE WHEN NEW.postmortem THEN 'postmortem' ELSE 'update' END;
  ELSE
    page:=NEW.page_id;
    source:=NEW.id;
    IF TG_TABLE_NAME='status_maintenance' THEN
      event_kind:='maintenance';
    ELSIF NEW.resolved_at IS NOT NULL THEN
      event_kind:='recovery';
    ELSIF TG_OP='INSERT' OR NOT OLD.visible THEN
      event_kind:='opened';
    ELSE
      RETURN NULL;
    END IF;
  END IF;
  IF NOT EXISTS(SELECT FROM public.status_pages WHERE id=page AND published AND subscriptions AND archived_at IS NULL)
    THEN RETURN NULL; END IF;
  body:=wp_status.message(event_kind,source,seq);
  IF body IS NULL THEN RETURN NULL; END IF;
  fingerprint:=encode(sha256(convert_to(body::text,'UTF8')),'hex');
  identity_key:=event_kind||':'||source||':'||coalesce(seq::text,'')||
    CASE WHEN event_kind='maintenance' THEN fingerprint ELSE '' END;
  INSERT INTO public.status_notifications(page_id,subscriber_id,generation,channel,event_key,kind,source_id,sequence,revision)
    SELECT page,s.id,s.generation,s.channel,identity_key,event_kind,source,seq,fingerprint
    FROM public.status_subscribers s WHERE s.page_id=page AND s.verified_at IS NOT NULL AND s.revoked_at IS NULL
      AND (s.maintenance OR event_kind<>'maintenance') AND (s.updates OR event_kind NOT IN ('update','postmortem'))
    ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
-- Deferred until all component links and the approval flag are visible, still in the publishing transaction.
CREATE CONSTRAINT TRIGGER status_open_mail AFTER INSERT OR UPDATE ON public.status_incidents
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION wp_status.enqueue();
CREATE CONSTRAINT TRIGGER status_update_mail AFTER INSERT ON public.status_incident_updates
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION wp_status.enqueue();
CREATE CONSTRAINT TRIGGER status_maintenance_mail AFTER INSERT OR UPDATE ON public.status_maintenance
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION wp_status.enqueue();

CREATE OR REPLACE FUNCTION wp_status.take_delivery(hooks boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE job public.status_notifications;
BEGIN
  -- A dead dispatcher could already have sent the bytes. Never re-send on lease expiry.
  UPDATE public.status_notifications SET state='review',outcome='uncertain',lease_token=NULL,lease_until=NULL
    WHERE state='sending' AND lease_until<=clock_timestamp();
  SELECT * INTO job FROM public.status_notifications n
    WHERE n.state IN ('pending','retry') AND n.next_attempt<=now() AND (n.channel='email' OR hooks)
      AND NOT EXISTS (SELECT FROM public.status_notifications prior WHERE prior.subscriber_id=n.subscriber_id
        AND prior.state IN ('pending','sending','retry') AND (prior.created_at,prior.id)<(n.created_at,n.id))
    ORDER BY n.created_at,n.id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.status_notifications SET state='sending',attempts=attempts+1,
    lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '30 seconds'
    WHERE id=job.id RETURNING * INTO job;
  RETURN jsonb_build_object('id',job.id,'lease',job.lease_token);
END;
$$;

-- Reauthorize the exact claim after network setup, before releasing any signed bytes.
CREATE OR REPLACE FUNCTION wp_status.delivery_payload(p_id uuid,p_lease uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE job public.status_notifications; sub public.status_subscribers; page public.status_pages; body jsonb;
BEGIN
  SELECT * INTO job FROM public.status_notifications WHERE id=p_id AND state='sending'
    AND lease_token=p_lease AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO sub FROM public.status_subscribers WHERE id=job.subscriber_id AND generation=job.generation
    AND revoked_at IS NULL;
  SELECT p.* INTO page FROM public.status_pages p JOIN public.organizations o ON o.id=p.organization_id
    JOIN public.users u ON u.id=o.owner_id WHERE p.id=job.page_id AND p.subscriptions AND p.published
    AND p.archived_at IS NULL AND u.custom_limits #> '{features,status_pages}'='true'::jsonb;
  IF job.kind='confirmation' THEN
    IF sub.verified_at IS NULL AND sub.verify_digest IS NOT NULL AND sub.expires_at>clock_timestamp()
      AND sub.consent_slug=page.slug THEN body:='{}'; END IF;
  ELSIF sub.verified_at IS NOT NULL AND (sub.maintenance OR job.kind<>'maintenance')
    AND (sub.updates OR job.kind NOT IN ('update','postmortem')) THEN
    body:=wp_status.message(job.kind,job.source_id,job.sequence);
    IF encode(sha256(convert_to(body::text,'UTF8')),'hex')<>job.revision THEN body:=NULL; END IF;
  END IF;
  IF sub.id IS NULL OR page.id IS NULL OR body IS NULL THEN
    UPDATE public.status_notifications SET state='cancelled',outcome='withdrawn',lease_token=NULL,lease_until=NULL WHERE id=job.id;
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('id',job.id,'lease',job.lease_token,'channel',job.channel,'kind',job.kind,
    'envelope',sub.envelope,'generation',sub.generation,'slug',page.slug,'consentSlug',sub.consent_slug,
    'page',page.name,'body',body);
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.finish_delivery(job uuid,lease uuid,result text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF result NOT IN ('accepted','temporary','rejected','uncertain') OR result IS NULL THEN RAISE SQLSTATE 'PT400'; END IF;
  UPDATE public.status_notifications SET outcome=result,lease_until=NULL,lease_token=NULL,
    state=CASE WHEN result='accepted' THEN 'delivered' WHEN result='uncertain' THEN 'review'
      WHEN result='temporary' AND attempts<4 AND EXISTS (SELECT FROM public.status_subscribers s
        WHERE s.id=subscriber_id AND s.generation=status_notifications.generation AND s.revoked_at IS NULL)
      THEN 'retry' ELSE 'failed' END,
    next_attempt=clock_timestamp()+make_interval(secs=>30*(1<<(attempts-1)))
    WHERE id=job AND lease_token=lease AND state='sending' AND lease_until>clock_timestamp();
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION wp_status.message(text,uuid,integer),wp_status.enqueue(),
  wp_status.take_delivery(boolean),wp_status.delivery_payload(uuid,uuid),wp_status.finish_delivery(uuid,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role,wp_status_worker;
GRANT EXECUTE ON FUNCTION wp_status.take_delivery(boolean),wp_status.delivery_payload(uuid,uuid),
  wp_status.finish_delivery(uuid,uuid,text) TO wp_status_dispatch;

CREATE OR REPLACE FUNCTION public.status_delivery_admin(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE page uuid:=p_id; skip_rows integer:=coalesce((p_data->>'offset')::integer,0);
BEGIN
  IF p_action IN ('subscriber.remove','hook.challenge','hook.confirm') THEN SELECT page_id INTO page FROM public.status_subscribers WHERE id=p_id;
  ELSIF p_action='delivery.review' THEN SELECT page_id INTO page FROM public.status_notifications WHERE id=p_id;
  END IF;
  PERFORM public.status_access(p_actor,NULL,page,true);
  CASE p_action
    WHEN 'subscriber.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(item),'[]') FROM (
        SELECT id,masked,channel,requested_at,verified_at,maintenance,updates,
          CASE WHEN channel='webhook' THEN generation END AS challenge FROM public.status_subscribers
        WHERE page_id=page AND revoked_at IS NULL ORDER BY requested_at DESC,id LIMIT 51 OFFSET skip_rows
      ) item);
    WHEN 'delivery.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(item),'[]') FROM (
        SELECT n.id,s.masked,n.kind,n.channel,n.state,n.attempts,n.outcome,n.created_at,n.next_attempt
        FROM public.status_notifications n JOIN public.status_subscribers s ON n.subscriber_id=s.id
        WHERE n.page_id=page ORDER BY n.created_at DESC,n.id LIMIT 51 OFFSET skip_rows
      ) item);
    WHEN 'hook.create' THEN
      INSERT INTO public.status_subscribers AS s(page_id,channel,address_key,masked,envelope,generation,expires_at)
        VALUES(page,'webhook',encode(sha256(convert_to(page::text||':'||(p_data->>'addressKey'),'UTF8')),'hex'),
          p_data->>'masked',p_data->>'envelope',(p_data->>'generation')::uuid,clock_timestamp()+interval '24 hours')
        ON CONFLICT(page_id,channel,address_key) DO UPDATE SET
          generation=excluded.generation,envelope=excluded.envelope,expires_at=excluded.expires_at,
          revoked_at=NULL,verified_at=NULL,requested_at=clock_timestamp()
          WHERE s.revoked_at IS NOT NULL OR s.verified_at IS NULL AND s.expires_at<=now()
        RETURNING id INTO p_id;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT409'; END IF;
    WHEN 'hook.challenge' THEN
      RETURN (SELECT jsonb_build_object('host',masked,'challenge',generation)
        FROM public.status_subscribers WHERE id=p_id AND channel='webhook' AND revoked_at IS NULL);
    WHEN 'hook.confirm' THEN
      UPDATE public.status_subscribers SET verified_at=clock_timestamp(),expires_at=NULL
        WHERE id=p_id AND page_id=page AND revoked_at IS NULL AND channel='webhook'
        AND generation=(p_data->>'challenge')::uuid AND expires_at>clock_timestamp();
      IF NOT FOUND THEN RAISE SQLSTATE 'PT409'; END IF;
    WHEN 'subscriber.remove' THEN
      UPDATE public.status_subscribers SET revoked_at=clock_timestamp(),verify_digest=NULL,unsubscribe_digest=NULL
        WHERE page_id=page AND id=p_id AND revoked_at IS NULL;
    WHEN 'delivery.settings' THEN
      UPDATE public.status_pages SET subscriptions=(p_data->>'enabled')::boolean WHERE id=page;
      IF NOT (p_data->>'enabled')::boolean THEN
        UPDATE public.status_notifications SET state='cancelled',outcome='withdrawn'
          WHERE page_id=page AND state IN ('pending','retry');
      END IF;
    WHEN 'delivery.review' THEN
      UPDATE public.status_notifications SET state=CASE WHEN (p_data->>'accepted')::boolean THEN 'delivered' ELSE 'failed' END,
        outcome=CASE WHEN (p_data->>'accepted')::boolean THEN 'accepted' ELSE 'rejected' END
        WHERE id=p_id AND page_id=page AND state='review';
      IF NOT FOUND THEN RAISE SQLSTATE 'PT409'; END IF;
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
  PERFORM public.status_record(p_actor,page,p_action,p_id);
  RETURN jsonb_build_object('id',p_id);
END;
$$;
CREATE OR REPLACE FUNCTION public.status_delivery_site(p_slug text,p_data jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT public.status_site(p_slug,p_data) || jsonb_build_object('subscriptions',
    (SELECT subscriptions FROM public.status_pages WHERE slug=p_slug AND published AND archived_at IS NULL));
$$;
REVOKE ALL ON FUNCTION public.status_delivery_admin(uuid,text,uuid,jsonb),public.status_delivery_site(text,jsonb)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_delivery_admin(uuid,text,uuid,jsonb),public.status_delivery_site(text,jsonb)
  TO service_role;

-- A published review is a new sequence entry, never a visibility flip on an old draft.
CREATE OR REPLACE FUNCTION public.status_postmortem(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE page uuid; entry public.status_incident_updates;
BEGIN
  SELECT page_id INTO page FROM public.status_incidents WHERE id=p_id;
  PERFORM public.status_access(p_actor,NULL,page,true);
  IF p_action<>'postmortem.create' OR NOT EXISTS
    (SELECT FROM public.status_incidents WHERE id=p_id AND page_id=page AND resolved_at IS NOT NULL)
    THEN RAISE SQLSTATE 'PT409'; END IF;
  INSERT INTO public.status_incident_updates(incident_id,sequence,message,visible,postmortem)
    SELECT p_id,coalesce(max(sequence),0)+1,'Postmortem · '||(p_data->>'message'),
      coalesce((p_data->>'visible')::boolean,false),true
    FROM public.status_incident_updates WHERE incident_id=p_id RETURNING * INTO entry;
  PERFORM public.status_record(p_actor,page,'postmortem.create',p_id);
  RETURN to_jsonb(entry);
END;
$$;
REVOKE ALL ON FUNCTION public.status_postmortem(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_postmortem(uuid,text,uuid,jsonb) TO service_role;

CREATE TABLE IF NOT EXISTS public.status_domains(
  page_id uuid PRIMARY KEY REFERENCES public.status_pages(id) ON DELETE CASCADE,
  hostname text NOT NULL CHECK(hostname ~ '^[a-z0-9.-]{4,230}$'),
  challenge uuid NOT NULL DEFAULT gen_random_uuid(),
  challenge_until timestamptz NOT NULL DEFAULT now()+interval '24 hours',
  verified_until timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS status_domain_active ON public.status_domains(hostname) WHERE verified_until IS NOT NULL;
ALTER TABLE public.status_domains ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.status_domains FROM PUBLIC,anon,authenticated,wp_status_worker,wp_status_dispatch,service_role;
CREATE POLICY status_domain_service ON public.status_domains TO service_role USING(true) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.status_domains TO service_role;

CREATE OR REPLACE FUNCTION public.status_domain_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE binding public.status_domains;
BEGIN
  PERFORM public.status_access(p_actor,NULL,p_id,true);
  CASE p_action
    WHEN 'domain.get' THEN
      RETURN coalesce((SELECT to_jsonb(d) FROM public.status_domains d WHERE page_id=p_id),'{}');
    WHEN 'domain.request' THEN
      INSERT INTO public.status_domains AS d(page_id,hostname) VALUES(p_id,p_data->>'hostname')
        ON CONFLICT(page_id) DO UPDATE SET hostname=excluded.hostname,challenge=excluded.challenge,
          challenge_until=excluded.challenge_until,
          verified_until=CASE WHEN d.hostname=excluded.hostname THEN d.verified_until END;
    WHEN 'domain.verify' THEN
      SELECT * INTO binding FROM public.status_domains WHERE page_id=p_id AND challenge=(p_data->>'challenge')::uuid
        AND hostname=p_data->>'hostname' AND challenge_until>now() FOR UPDATE;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT409'; END IF;
      PERFORM pg_advisory_xact_lock(62819,hashtext(binding.hostname));
      UPDATE public.status_domains SET verified_until=NULL,challenge_until=now()
        WHERE hostname=binding.hostname AND page_id<>p_id AND verified_until<=now();
      UPDATE public.status_domains SET verified_until=now()+interval '24 hours',challenge_until=now() WHERE page_id=p_id;
    WHEN 'domain.detach' THEN
      DELETE FROM public.status_domains WHERE page_id=p_id;
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
  PERFORM public.status_record(p_actor,p_id,p_action,p_id);
  RETURN coalesce((SELECT to_jsonb(d) FROM public.status_domains d WHERE page_id=p_id),'{}');
END;
$$;
CREATE OR REPLACE FUNCTION public.status_domain_site(p_host text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE slug text;
BEGIN
  SELECT p.slug INTO slug FROM public.status_domains d JOIN public.status_pages p ON p.id=d.page_id
    WHERE d.hostname=p_host AND d.verified_until>now() AND p.published AND p.archived_at IS NULL;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
  RETURN public.status_site(slug,p_data);
END;
$$;
REVOKE ALL ON FUNCTION public.status_domain_api(uuid,text,uuid,jsonb),public.status_domain_site(text,jsonb)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_domain_api(uuid,text,uuid,jsonb),public.status_domain_site(text,jsonb)
  TO service_role;

-- A pair shares a single capacity slot. Only one region can dial at a time.
ALTER TABLE public.status_jobs ADD COLUMN IF NOT EXISTS regional_first text,
  ADD COLUMN IF NOT EXISTS regional_taken boolean NOT NULL DEFAULT false;
ALTER TABLE public.status_checks ADD COLUMN IF NOT EXISTS regions jsonb;

CREATE OR REPLACE FUNCTION wp_status.claim_peer()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.status_jobs;
BEGIN
  SELECT a.* INTO j FROM public.status_jobs a JOIN public.status_monitors m ON m.id=a.monitor_id
    WHERE a.regional_first IS NOT NULL AND NOT a.regional_taken AND a.lease_until>clock_timestamp()
      AND a.version=m.version AND wp_status.eligible(m.id)
    ORDER BY a.lease_until LIMIT 1 FOR UPDATE OF m,a SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.status_jobs SET regional_taken=true,lease_token=gen_random_uuid(),authorized=false
    WHERE id=j.id RETURNING * INTO j;
  RETURN (SELECT jsonb_build_object('id',j.id,'token',j.lease_token,
    'budget',floor(extract(epoch FROM j.lease_until-clock_timestamp())*1000),
    'url',m.target_url,'challenge',m.challenge,'timeout',m.timeout_ms,'expected',m.expected_code)
    FROM public.status_monitors m WHERE m.id=j.monitor_id);
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.record_region(jid uuid,token uuid,result text,code integer,latency integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  j public.status_jobs;
  global_result text:='worker';
  failures text[]:=ARRAY['timeout','connection','unexpected_code','tls','oversize'];
BEGIN
  SELECT a.* INTO j FROM public.status_jobs a JOIN public.status_monitors m ON m.id=a.monitor_id
    WHERE a.id=jid AND a.lease_token=token AND a.version=m.version FOR UPDATE OF m,a;
  IF NOT FOUND OR j.lease_until<=clock_timestamp() OR NOT wp_status.eligible(j.monitor_id)
    OR result IS NULL OR (result<>ALL(failures) AND result NOT IN ('ok','worker','dns','unverified','blocked'))
    OR (NOT j.authorized AND result NOT IN ('worker','dns','unverified','blocked')) THEN RETURN false; END IF;
  IF result IN ('ok','unexpected_code') AND (code IS NULL OR (result='ok') IS DISTINCT FROM
    (SELECT expected_code=code FROM public.status_monitors WHERE id=j.monitor_id)) THEN RETURN false; END IF;
  IF j.regional_first IS NULL AND result IN ('dns','unverified','blocked') THEN
    -- Lost proof or an unsafe primary address must suspend the target before any peer attempt.
    UPDATE public.status_monitors SET enabled=false,verified_until=NULL WHERE id=j.monitor_id;
    INSERT INTO public.status_checks(monitor_id,scheduled_at,outcome,regions)
      VALUES(j.monitor_id,j.scheduled_at,result,jsonb_build_object('primary',result,'peer','skipped'));
    DELETE FROM public.status_jobs WHERE id=j.id;
    RETURN true;
  ELSIF j.regional_first IS NULL THEN
    -- Fence the first capability. Existing expiry handling finalizes an abandoned pair as a gap.
    UPDATE public.status_jobs SET regional_first=result,attempts=3,lease_token=NULL,authorized=false WHERE id=j.id;
    RETURN true;
  END IF;
  IF NOT j.regional_taken THEN RETURN false; END IF;
  IF result='ok' AND j.regional_first='ok' THEN global_result:='ok';
  ELSIF result=ANY(failures) AND j.regional_first=ANY(failures) THEN global_result:=result;
  ELSIF result IN ('dns','unverified','blocked') OR j.regional_first IN ('dns','unverified','blocked') THEN
    global_result:=CASE WHEN result IN ('dns','unverified','blocked') THEN result ELSE j.regional_first END;
    UPDATE public.status_monitors SET enabled=false,verified_until=NULL WHERE id=j.monitor_id;
  END IF;
  INSERT INTO public.status_checks(monitor_id,scheduled_at,outcome,http_code,latency_ms,regions)
    VALUES(j.monitor_id,j.scheduled_at,global_result,CASE WHEN global_result=result THEN code END,
      CASE WHEN global_result=result THEN latency END,jsonb_build_object('primary',j.regional_first,'peer',result));
  DELETE FROM public.status_jobs WHERE id=j.id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.region_gap() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  SELECT jsonb_build_object('primary',regional_first,'peer','missing') INTO NEW.regions FROM public.status_jobs
    WHERE monitor_id=NEW.monitor_id AND scheduled_at=NEW.scheduled_at AND regional_first IS NOT NULL;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER status_region_gap BEFORE INSERT ON public.status_checks FOR EACH ROW
  WHEN (NEW.outcome='worker' AND NEW.regions IS NULL) EXECUTE FUNCTION wp_status.region_gap();
REVOKE ALL ON FUNCTION wp_status.claim_peer(),wp_status.record_region(uuid,uuid,text,integer,integer),wp_status.region_gap()
  FROM PUBLIC,anon,authenticated,service_role,wp_status_dispatch;
GRANT EXECUTE ON FUNCTION wp_status.claim_peer(),wp_status.record_region(uuid,uuid,text,integer,integer) TO wp_status_worker;

CREATE OR REPLACE FUNCTION public.status_checks_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  page uuid;
  size integer := coalesce((p_data->>'limit')::integer,50);
  cursor_id uuid := (p_data->>'cursor')::uuid;
  anchor timestamptz;
  items jsonb;
BEGIN
  IF p_action IS DISTINCT FROM 'monitor.checks' OR size NOT BETWEEN 1 AND 100 THEN RAISE SQLSTATE 'PT400'; END IF;
  SELECT page_id INTO page FROM public.status_monitors WHERE id=p_id;
  PERFORM public.status_access(p_actor,NULL,page,true);
  IF cursor_id IS NOT NULL THEN
    SELECT scheduled_at INTO anchor FROM public.status_checks WHERE id=cursor_id AND monitor_id=p_id;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT400'; END IF;
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY scheduled_at DESC),'[]') INTO items FROM (
    SELECT id, monitor_version, interval_seconds, scheduled_at, observed_at, outcome, http_code, latency_ms, maintenance, slots, regions
    FROM public.status_checks WHERE monitor_id=p_id AND (anchor IS NULL OR scheduled_at<anchor)
    ORDER BY scheduled_at DESC LIMIT size+1
  ) c;
  RETURN jsonb_build_object('items',items-size,'next_cursor',
    CASE WHEN jsonb_array_length(items)>size THEN items->(size-1)->>'id' END);
END;
$$;
REVOKE ALL ON FUNCTION public.status_checks_api(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_checks_api(uuid,text,uuid,jsonb) TO service_role;


-- Cloud only. Isolated from customer status_* tables.
-- Stores one daily WebPulse platform check per service per India calendar date (Asia/Kolkata),
-- fenced run leases, independent alert state, and a deduplicated operator alert outbox.

DO $role$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'wp_platform_monitor') THEN
    CREATE ROLE wp_platform_monitor NOLOGIN NOINHERIT;
  END IF;
  IF EXISTS (
    SELECT FROM pg_roles
    WHERE rolname = 'wp_platform_monitor'
      AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolcanlogin OR rolreplication)
  ) OR EXISTS (
    SELECT FROM pg_auth_members WHERE member = 'wp_platform_monitor'::regrole
  ) THEN
    RAISE EXCEPTION 'Unsafe platform monitor role';
  END IF;
END;
$role$;

CREATE SCHEMA IF NOT EXISTS wp_platform;
REVOKE ALL ON SCHEMA wp_platform FROM PUBLIC, anon, authenticated, service_role, wp_platform_monitor;
GRANT USAGE ON SCHEMA wp_platform TO wp_platform_monitor;

CREATE TABLE IF NOT EXISTS public.platform_daily_services (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9_-]{0,31}$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  enabled boolean NOT NULL DEFAULT false,
  enrolled_date date,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Seed only the six approved public targets, disabled by default.
INSERT INTO public.platform_daily_services (id, name, enabled, enrolled_date)
VALUES
  ('marketing', 'Website', false, NULL),
  ('v1', 'Dashboard', false, NULL),
  ('v2', 'Beta dashboard', false, NULL),
  ('api', 'API health endpoint', false, NULL),
  ('cdn', 'Tracker CDN', false, NULL),
  ('docs', 'Documentation', false, NULL)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.platform_daily_runs (
  check_date date PRIMARY KEY,
  scheduled_at timestamptz NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'running'
    CHECK (state IN ('running', 'completed', 'failed', 'overdue', 'skipped')),
  lease_token uuid,
  lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 10),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  summary_code text CHECK (summary_code IS NULL OR summary_code ~ '^[a-z0-9_]{1,40}$'),
  CHECK (check_date = (scheduled_at AT TIME ZONE 'Asia/Kolkata')::date),
  CHECK ((state = 'running') = (lease_token IS NOT NULL AND lease_until IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS public.platform_daily_checks (
  service_id text NOT NULL REFERENCES public.platform_daily_services(id) ON DELETE RESTRICT,
  check_date date NOT NULL,
  scheduled_at timestamptz NOT NULL,
  observed_at timestamptz NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('operational', 'failed', 'unknown', 'maintenance')),
  reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[a-z0-9_]{1,40}$'),
  http_code integer CHECK (http_code IS NULL OR http_code BETWEEN 100 AND 599),
  latency_ms integer CHECK (latency_ms IS NULL OR latency_ms BETWEEN 0 AND 60000),
  attempt_count integer NOT NULL CHECK (attempt_count BETWEEN 1 AND 3),
  maintenance boolean NOT NULL DEFAULT false,
  PRIMARY KEY (service_id, check_date),
  CHECK (check_date = (scheduled_at AT TIME ZONE 'Asia/Kolkata')::date),
  CHECK (outcome <> 'maintenance' OR maintenance)
);
CREATE INDEX IF NOT EXISTS platform_daily_checks_date_idx
  ON public.platform_daily_checks(check_date);

-- Retained independently of the 90-day check window so unresolved alerts survive day-91 pruning.
CREATE TABLE IF NOT EXISTS public.platform_alert_state (
  service_id text PRIMARY KEY REFERENCES public.platform_daily_services(id) ON DELETE RESTRICT,
  last_state text NOT NULL DEFAULT 'unknown' CHECK (last_state IN ('unknown', 'operational', 'failed')),
  alert_open boolean NOT NULL DEFAULT false,
  opened_date date,
  opened_at timestamptz,
  last_observed_date date,
  last_observed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (NOT alert_open OR (last_state = 'failed' AND opened_date IS NOT NULL AND opened_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS public.platform_alert_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id text NOT NULL REFERENCES public.platform_daily_services(id) ON DELETE RESTRICT,
  check_date date NOT NULL,
  transition text NOT NULL CHECK (transition IN ('failure', 'recovery')),
  channel text NOT NULL DEFAULT 'email' CHECK (channel = 'email'),
  recipient text NOT NULL DEFAULT 'alerts@webpulseanalytics.tech'
    CHECK (recipient = 'alerts@webpulseanalytics.tech'),
  observed_at timestamptz NOT NULL,
  reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[a-z0-9_]{1,40}$'),
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'sending', 'retry', 'delivered', 'failed', 'review')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 4),
  next_attempt timestamptz NOT NULL DEFAULT clock_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  outcome text CHECK (outcome IS NULL OR outcome IN ('accepted', 'temporary', 'rejected', 'uncertain')),
  provider_message_id text CHECK (provider_message_id IS NULL OR length(provider_message_id) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (service_id, check_date, transition, recipient, channel)
);
CREATE INDEX IF NOT EXISTS platform_alert_outbox_due_idx
  ON public.platform_alert_outbox(next_attempt, created_at)
  WHERE state IN ('pending', 'retry');
CREATE INDEX IF NOT EXISTS platform_alert_outbox_state_idx
  ON public.platform_alert_outbox(state, created_at);

DO $policies$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY[
    'platform_daily_services',
    'platform_daily_checks'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format(
      'REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role, wp_platform_monitor',
      tab
    );
    EXECUTE format('GRANT SELECT ON public.%I TO service_role', tab);
    EXECUTE format('DROP POLICY IF EXISTS api_read ON public.%I', tab);
    EXECUTE format('CREATE POLICY api_read ON public.%I FOR SELECT TO service_role USING (true)', tab);
  END LOOP;

  FOREACH tab IN ARRAY ARRAY[
    'platform_daily_runs',
    'platform_alert_state',
    'platform_alert_outbox'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format(
      'REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role, wp_platform_monitor',
      tab
    );
    EXECUTE format('DROP POLICY IF EXISTS owner_only ON public.%I', tab);
    EXECUTE format(
      'CREATE POLICY owner_only ON public.%I FOR ALL TO CURRENT_USER USING (true) WITH CHECK (true)',
      tab
    );
  END LOOP;
END;
$policies$;

CREATE OR REPLACE FUNCTION wp_platform.ist_date(p_instant timestamptz)
RETURNS date LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT (p_instant AT TIME ZONE 'Asia/Kolkata')::date;
$$;

-- Acquire or take over an expired daily run lease for the India date derived from p_scheduled_at.
CREATE OR REPLACE FUNCTION wp_platform.acquire_run(
  p_scheduled_at timestamptz,
  p_now timestamptz DEFAULT clock_timestamp(),
  p_lease_seconds integer DEFAULT 120
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_date date;
  v_run public.platform_daily_runs;
  v_token uuid;
  v_until timestamptz;
BEGIN
  IF p_scheduled_at IS NULL OR p_now IS NULL OR p_lease_seconds IS NULL
    OR p_lease_seconds NOT BETWEEN 10 AND 300 THEN
    RAISE SQLSTATE 'PT400';
  END IF;
  IF p_scheduled_at > p_now + interval '5 seconds' THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'future_invocation');
  END IF;
  IF p_scheduled_at < p_now - interval '24 hours' THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'obsolete_invocation');
  END IF;

  v_date := wp_platform.ist_date(p_scheduled_at);
  -- Serialize lease acquisition for the platform daily monitor (distinct from wp_status 82119).
  PERFORM pg_advisory_xact_lock(82120, 1);

  SELECT * INTO v_run FROM public.platform_daily_runs WHERE check_date = v_date FOR UPDATE;
  IF FOUND AND v_run.scheduled_at <> p_scheduled_at THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'scheduled_mismatch', 'check_date', v_date);
  END IF;

  v_token := gen_random_uuid();
  v_until := p_now + make_interval(secs => p_lease_seconds);

  IF NOT FOUND THEN
    INSERT INTO public.platform_daily_runs (
      check_date, scheduled_at, state, lease_token, lease_until, attempts, started_at
    ) VALUES (
      v_date, p_scheduled_at, 'running', v_token, v_until, 1, p_now
    ) RETURNING * INTO v_run;
    RETURN jsonb_build_object(
      'acquired', true,
      'check_date', v_run.check_date,
      'lease_token', v_run.lease_token,
      'lease_until', v_run.lease_until,
      'attempts', v_run.attempts
    );
  END IF;

  IF v_run.state = 'completed' THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'already_completed', 'check_date', v_date);
  END IF;
  IF v_run.state = 'skipped' THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'skipped', 'check_date', v_date);
  END IF;
  IF v_run.state = 'running' AND v_run.lease_until > p_now THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'lease_held', 'check_date', v_date);
  END IF;
  IF v_run.attempts >= 10 THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'attempt_cap', 'check_date', v_date);
  END IF;

  UPDATE public.platform_daily_runs SET
    state = 'running',
    lease_token = v_token,
    lease_until = v_until,
    attempts = attempts + 1,
    started_at = p_now,
    finished_at = NULL,
    summary_code = NULL
  WHERE check_date = v_date
  RETURNING * INTO v_run;

  RETURN jsonb_build_object(
    'acquired', true,
    'check_date', v_run.check_date,
    'lease_token', v_run.lease_token,
    'lease_until', v_run.lease_until,
    'attempts', v_run.attempts
  );
END;
$$;

-- Record one sanitized result per service per India date and atomically persist alert transitions.
CREATE OR REPLACE FUNCTION wp_platform.record_observation(
  p_check_date date,
  p_lease_token uuid,
  p_service_id text,
  p_observed_at timestamptz,
  p_outcome text,
  p_reason_code text DEFAULT NULL,
  p_http_code integer DEFAULT NULL,
  p_latency_ms integer DEFAULT NULL,
  p_attempt_count integer DEFAULT 1,
  p_maintenance boolean DEFAULT false,
  p_now timestamptz DEFAULT clock_timestamp()
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_run public.platform_daily_runs;
  v_maint boolean := coalesce(p_maintenance, false) OR p_outcome = 'maintenance';
  v_inserted integer;
  v_alert public.platform_alert_state;
BEGIN
  IF p_check_date IS NULL OR p_lease_token IS NULL OR p_service_id IS NULL
    OR p_observed_at IS NULL OR p_now IS NULL OR p_outcome IS NULL THEN
    RAISE SQLSTATE 'PT400';
  END IF;

  SELECT * INTO v_run FROM public.platform_daily_runs
  WHERE check_date = p_check_date FOR UPDATE;
  IF NOT FOUND OR v_run.state <> 'running'
    OR v_run.lease_token IS DISTINCT FROM p_lease_token
    OR v_run.lease_until <= p_now THEN
    RETURN false;
  END IF;

  PERFORM 1 FROM public.platform_daily_services WHERE id = p_service_id;
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT404';
  END IF;

  INSERT INTO public.platform_daily_checks (
    service_id, check_date, scheduled_at, observed_at, outcome,
    reason_code, http_code, latency_ms, attempt_count, maintenance
  ) VALUES (
    p_service_id, p_check_date, v_run.scheduled_at, p_observed_at, p_outcome,
    p_reason_code, p_http_code, p_latency_ms, p_attempt_count, v_maint
  ) ON CONFLICT (service_id, check_date) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RETURN false;
  END IF;

  -- Maintenance and unknown/observer faults never mutate alert state or enqueue notifications.
  IF v_maint OR p_outcome IN ('unknown', 'maintenance') THEN
    RETURN true;
  END IF;

  INSERT INTO public.platform_alert_state (service_id)
  VALUES (p_service_id)
  ON CONFLICT (service_id) DO NOTHING;

  SELECT * INTO v_alert FROM public.platform_alert_state
  WHERE service_id = p_service_id FOR UPDATE;

  IF v_alert.last_observed_date IS NOT NULL AND p_check_date <= v_alert.last_observed_date THEN
    RETURN true;
  END IF;

  IF p_outcome = 'failed' THEN
    IF NOT v_alert.alert_open THEN
      UPDATE public.platform_alert_state SET
        last_state = 'failed',
        alert_open = true,
        opened_date = p_check_date,
        opened_at = p_observed_at,
        last_observed_date = p_check_date,
        last_observed_at = p_observed_at,
        updated_at = p_now
      WHERE service_id = p_service_id;

      INSERT INTO public.platform_alert_outbox (
        service_id, check_date, transition, observed_at, reason_code
      ) VALUES (
        p_service_id, p_check_date, 'failure', p_observed_at, p_reason_code
      ) ON CONFLICT (service_id, check_date, transition, recipient, channel) DO NOTHING;
    ELSE
      UPDATE public.platform_alert_state SET
        last_state = 'failed',
        last_observed_date = p_check_date,
        last_observed_at = p_observed_at,
        updated_at = p_now
      WHERE service_id = p_service_id;
    END IF;
  ELSIF p_outcome = 'operational' THEN
    IF v_alert.alert_open THEN
      UPDATE public.platform_alert_state SET
        last_state = 'operational',
        alert_open = false,
        opened_date = NULL,
        opened_at = NULL,
        last_observed_date = p_check_date,
        last_observed_at = p_observed_at,
        updated_at = p_now
      WHERE service_id = p_service_id;

      INSERT INTO public.platform_alert_outbox (
        service_id, check_date, transition, observed_at, reason_code
      ) VALUES (
        p_service_id, p_check_date, 'recovery', p_observed_at, p_reason_code
      ) ON CONFLICT (service_id, check_date, transition, recipient, channel) DO NOTHING;
    ELSE
      UPDATE public.platform_alert_state SET
        last_state = 'operational',
        last_observed_date = p_check_date,
        last_observed_at = p_observed_at,
        updated_at = p_now
      WHERE service_id = p_service_id;
    END IF;
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION wp_platform.finish_run(
  p_check_date date,
  p_lease_token uuid,
  p_state text,
  p_summary_code text DEFAULT NULL,
  p_now timestamptz DEFAULT clock_timestamp()
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_state IS NULL OR p_state NOT IN ('completed', 'failed', 'overdue', 'skipped')
    OR p_check_date IS NULL OR p_lease_token IS NULL OR p_now IS NULL THEN
    RAISE SQLSTATE 'PT400';
  END IF;

  UPDATE public.platform_daily_runs SET
    state = p_state,
    lease_token = NULL,
    lease_until = NULL,
    finished_at = p_now,
    summary_code = p_summary_code
  WHERE check_date = p_check_date
    AND state = 'running'
    AND lease_token = p_lease_token
    AND lease_until > p_now;

  RETURN FOUND;
END;
$$;

-- Keep exactly p_keep_days India calendar dates including today (minimum 90).
-- Never deletes platform_alert_state or unresolved/review outbox entries.
CREATE OR REPLACE FUNCTION wp_platform.prune_expired(
  p_now timestamptz DEFAULT clock_timestamp(),
  p_keep_days integer DEFAULT 90
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cutoff date;
  v_checks integer := 0;
  v_runs integer := 0;
  v_outbox integer := 0;
BEGIN
  IF p_now IS NULL OR p_keep_days IS NULL OR p_keep_days NOT BETWEEN 90 AND 365 THEN
    RAISE SQLSTATE 'PT400';
  END IF;
  IF NOT pg_try_advisory_xact_lock(82120, 2) THEN
    RETURN jsonb_build_object('skipped', true);
  END IF;

  v_cutoff := wp_platform.ist_date(p_now) - (p_keep_days - 1);

  DELETE FROM public.platform_daily_checks
  WHERE (service_id, check_date) IN (
    SELECT service_id, check_date FROM public.platform_daily_checks
    WHERE check_date < v_cutoff
    ORDER BY check_date, service_id
    LIMIT 500
  );
  GET DIAGNOSTICS v_checks = ROW_COUNT;

  DELETE FROM public.platform_daily_runs
  WHERE check_date IN (
    SELECT check_date FROM public.platform_daily_runs
    WHERE check_date < v_cutoff AND state <> 'running'
    ORDER BY check_date
    LIMIT 500
  );
  GET DIAGNOSTICS v_runs = ROW_COUNT;

  DELETE FROM public.platform_alert_outbox
  WHERE id IN (
    SELECT id FROM public.platform_alert_outbox
    WHERE check_date < v_cutoff AND state IN ('delivered', 'failed')
    ORDER BY check_date, created_at
    LIMIT 500
  );
  GET DIAGNOSTICS v_outbox = ROW_COUNT;

  RETURN jsonb_build_object(
    'cutoff_date', v_cutoff,
    'deleted_checks', v_checks,
    'deleted_runs', v_runs,
    'deleted_outbox', v_outbox
  );
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wp_platform FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  wp_platform.ist_date(timestamptz),
  wp_platform.acquire_run(timestamptz, timestamptz, integer),
  wp_platform.record_observation(date, uuid, text, timestamptz, text, text, integer, integer, integer, boolean, timestamptz),
  wp_platform.finish_run(date, uuid, text, text, timestamptz),
  wp_platform.prune_expired(timestamptz, integer)
TO wp_platform_monitor;


-- Phase 3: Disabled-by-default scheduler config, 00:30 IST overdue boundary, and free-tier quota guards.

CREATE TABLE IF NOT EXISTS public.platform_daily_config (
  id integer PRIMARY KEY CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false,
  max_monthly_runs integer NOT NULL DEFAULT 35 CHECK (max_monthly_runs BETWEEN 1 AND 62),
  max_daily_emails integer NOT NULL DEFAULT 20 CHECK (max_daily_emails BETWEEN 1 AND 100),
  max_monthly_emails integer NOT NULL DEFAULT 250 CHECK (max_monthly_emails BETWEEN 1 AND 3000),
  pause_reason text CHECK (pause_reason IS NULL OR pause_reason ~ '^[a-z0-9_]{1,40}$'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

INSERT INTO public.platform_daily_config (id, enabled, pause_reason)
VALUES (1, false, 'not_activated')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.platform_daily_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_daily_config FROM PUBLIC, anon, authenticated, service_role, wp_platform_monitor;
DROP POLICY IF EXISTS owner_only ON public.platform_daily_config;
CREATE POLICY owner_only ON public.platform_daily_config FOR ALL TO CURRENT_USER USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION wp_platform.check_run_allowance(
  p_now timestamptz DEFAULT clock_timestamp()
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cfg public.platform_daily_config;
  v_month_start timestamptz;
  v_runs integer;
BEGIN
  SELECT * INTO v_cfg FROM public.platform_daily_config WHERE id = 1;
  IF NOT FOUND OR NOT v_cfg.enabled THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', coalesce(v_cfg.pause_reason, 'disabled'),
      'runs_this_month', 0,
      'max_monthly_runs', coalesce(v_cfg.max_monthly_runs, 0)
    );
  END IF;

  v_month_start := date_trunc('month', p_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  SELECT count(*)::integer INTO v_runs
  FROM public.platform_daily_runs
  WHERE scheduled_at >= v_month_start
    AND scheduled_at < v_month_start + interval '1 month';

  IF v_runs >= v_cfg.max_monthly_runs THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'monthly_run_cap',
      'runs_this_month', v_runs,
      'max_monthly_runs', v_cfg.max_monthly_runs
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'runs_this_month', v_runs,
    'max_monthly_runs', v_cfg.max_monthly_runs
  );
END;
$$;

CREATE OR REPLACE FUNCTION wp_platform.set_monitoring_enabled(
  p_enabled boolean,
  p_reason text DEFAULT NULL,
  p_now timestamptz DEFAULT clock_timestamp()
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cfg public.platform_daily_config;
BEGIN
  IF p_enabled IS NULL OR p_now IS NULL THEN
    RAISE SQLSTATE 'PT400';
  END IF;
  UPDATE public.platform_daily_config SET
    enabled = p_enabled,
    pause_reason = CASE WHEN p_enabled THEN NULL ELSE coalesce(p_reason, 'paused_by_operator') END,
    updated_at = p_now
  WHERE id = 1
  RETURNING * INTO v_cfg;

  RETURN jsonb_build_object(
    'enabled', v_cfg.enabled,
    'pause_reason', v_cfg.pause_reason,
    'updated_at', v_cfg.updated_at
  );
END;
$$;

-- Mark an absent or abandoned daily slot overdue once 30 minutes past midnight IST (00:30 IST).
-- Never infers failure, success, or recovery, and never mutates alert state.
CREATE OR REPLACE FUNCTION wp_platform.mark_overdue(
  p_scheduled_at timestamptz,
  p_now timestamptz DEFAULT clock_timestamp()
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_date date;
  v_run public.platform_daily_runs;
BEGIN
  IF p_scheduled_at IS NULL OR p_now IS NULL THEN
    RAISE SQLSTATE 'PT400';
  END IF;
  IF p_now < p_scheduled_at + interval '30 minutes' THEN
    RETURN jsonb_build_object('marked', false, 'reason', 'before_overdue_boundary');
  END IF;

  v_date := wp_platform.ist_date(p_scheduled_at);
  PERFORM pg_advisory_xact_lock(82120, 1);

  SELECT * INTO v_run FROM public.platform_daily_runs WHERE check_date = v_date FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.platform_daily_runs (
      check_date, scheduled_at, state, lease_token, lease_until, attempts, started_at, finished_at, summary_code
    ) VALUES (
      v_date, p_scheduled_at, 'overdue', NULL, NULL, 1, p_scheduled_at, p_now, 'overdue_absent'
    );
    RETURN jsonb_build_object('marked', true, 'check_date', v_date, 'summary_code', 'overdue_absent');
  END IF;

  IF v_run.state = 'running' AND v_run.lease_until <= p_now THEN
    UPDATE public.platform_daily_runs SET
      state = 'overdue',
      lease_token = NULL,
      lease_until = NULL,
      finished_at = p_now,
      summary_code = 'overdue_unfinished'
    WHERE check_date = v_date;
    RETURN jsonb_build_object('marked', true, 'check_date', v_date, 'summary_code', 'overdue_unfinished');
  END IF;

  RETURN jsonb_build_object('marked', false, 'reason', v_run.state, 'check_date', v_date);
END;
$$;

REVOKE ALL ON FUNCTION
  wp_platform.check_run_allowance(timestamptz),
  wp_platform.set_monitoring_enabled(boolean, text, timestamptz),
  wp_platform.mark_overdue(timestamptz, timestamptz)
FROM PUBLIC, anon, authenticated, service_role, wp_platform_monitor;

GRANT EXECUTE ON FUNCTION
  wp_platform.check_run_allowance(timestamptz),
  wp_platform.mark_overdue(timestamptz, timestamptz)
TO wp_platform_monitor;


-- Phase 4: Bounded public read returning exactly 90 India calendar dates per enabled service.
-- Sanitized aggregates only; zero direct browser DB access.

CREATE OR REPLACE FUNCTION public.platform_daily_history(
  p_days integer DEFAULT 90,
  p_now timestamptz DEFAULT clock_timestamp()
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_today date;
  v_start date;
  v_overdue_today boolean;
  v_next_ist timestamptz;
  v_last_checked timestamptz;
  v_services jsonb;
  v_enabled boolean;
BEGIN
  IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 90 OR p_now IS NULL THEN
    RAISE SQLSTATE 'PT400';
  END IF;

  SELECT enabled INTO v_enabled FROM public.platform_daily_config WHERE id = 1;
  v_today := wp_platform.ist_date(p_now);
  v_start := v_today - (p_days - 1);
  v_overdue_today := p_now >= ((v_today::timestamp + interval '30 minutes') AT TIME ZONE 'Asia/Kolkata');
  v_next_ist := ((v_today + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');

  SELECT max(c.observed_at) INTO v_last_checked
  FROM public.platform_daily_checks c
  JOIN public.platform_daily_services s ON s.id = c.service_id
  WHERE s.enabled AND c.check_date BETWEEN v_start AND v_today;

  SELECT coalesce(jsonb_agg(svc ORDER BY svc->>'id'), '[]'::jsonb)
  INTO v_services
  FROM (
    SELECT jsonb_build_object(
      'id', s.id,
      'name', s.name,
      'enrolled_date', s.enrolled_date,
      'raw_passed', count(*) FILTER (WHERE d.status = 'operational'),
      'raw_completed', count(*) FILTER (WHERE d.status IN ('operational', 'failed')),
      'raw_rate', CASE
        WHEN count(*) FILTER (WHERE d.status IN ('operational', 'failed')) = 0 THEN NULL
        ELSE round(
          100.0 * count(*) FILTER (WHERE d.status = 'operational')
          / count(*) FILTER (WHERE d.status IN ('operational', 'failed')),
          2
        )
      END,
      'adjusted_passed', count(*) FILTER (WHERE d.status = 'operational' AND NOT d.maintenance),
      'adjusted_completed', count(*) FILTER (WHERE d.status IN ('operational', 'failed') AND NOT d.maintenance),
      'adjusted_rate', CASE
        WHEN count(*) FILTER (WHERE d.status IN ('operational', 'failed') AND NOT d.maintenance) = 0 THEN NULL
        ELSE round(
          100.0 * count(*) FILTER (WHERE d.status = 'operational' AND NOT d.maintenance)
          / count(*) FILTER (WHERE d.status IN ('operational', 'failed') AND NOT d.maintenance),
          2
        )
      END,
      'due_days', count(*) FILTER (WHERE d.status NOT IN ('unobserved', 'pending')),
      'coverage_completed', count(*) FILTER (WHERE d.status IN ('operational', 'failed')),
      'coverage_rate', CASE
        WHEN count(*) FILTER (WHERE d.status NOT IN ('unobserved', 'pending')) = 0 THEN NULL
        ELSE round(
          100.0 * count(*) FILTER (WHERE d.status IN ('operational', 'failed'))
          / count(*) FILTER (WHERE d.status NOT IN ('unobserved', 'pending')),
          2
        )
      END,
      'gaps', count(*) FILTER (WHERE d.status IN ('missing', 'overdue', 'unknown')),
      'earlier_unobserved', count(*) FILTER (WHERE d.status = 'unobserved'),
      'days', jsonb_agg(
        jsonb_build_object(
          'date', d.check_date,
          'status', d.status,
          'maintenance', d.maintenance,
          'observed_at', d.observed_at,
          'latency_ms', d.latency_ms,
          'reason_code', d.reason_code
        ) ORDER BY d.check_date ASC
      )
    ) AS svc
    FROM public.platform_daily_services s
    CROSS JOIN LATERAL (
      SELECT
        gs::date AS check_date,
        coalesce(c.maintenance, false) AS maintenance,
        c.observed_at,
        c.latency_ms,
        c.reason_code,
        CASE
          WHEN s.enrolled_date IS NULL OR gs::date < s.enrolled_date THEN 'unobserved'
          WHEN c.outcome IS NOT NULL THEN c.outcome
          WHEN gs::date = v_today AND NOT v_overdue_today THEN 'pending'
          WHEN r.state = 'overdue' THEN 'overdue'
          ELSE 'missing'
        END AS status
      FROM generate_series(v_start, v_today, interval '1 day') AS gs
      LEFT JOIN public.platform_daily_checks c
        ON c.service_id = s.id AND c.check_date = gs::date
      LEFT JOIN public.platform_daily_runs r
        ON r.check_date = gs::date
    ) d
    WHERE s.enabled
    GROUP BY s.id, s.name, s.enrolled_date
  ) sub;

  RETURN jsonb_build_object(
    'enabled', coalesce(v_enabled, false),
    'cadence', 'daily',
    'timezone', 'Asia/Kolkata',
    'window_days', p_days,
    'window_start', v_start,
    'window_end', v_today,
    'last_checked_at', v_last_checked,
    'next_scheduled_at', v_next_ist,
    'services', v_services
  );
END;
$$;

REVOKE ALL ON FUNCTION public.platform_daily_history(integer, timestamptz)
  FROM PUBLIC, anon, authenticated, wp_platform_monitor;
GRANT EXECUTE ON FUNCTION public.platform_daily_history(integer, timestamptz)
  TO service_role;


-- Phase 5: Bounded operator alert outbox claiming, quota guards, and review reconciliation.
-- Strictly restricted to email -> alerts@webpulseanalytics.tech. Zero customer sends.

CREATE OR REPLACE FUNCTION wp_platform.take_operator_alert(
  p_now timestamptz DEFAULT clock_timestamp()
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cfg public.platform_daily_config;
  v_day_start timestamptz;
  v_month_start timestamptz;
  v_daily_count integer;
  v_monthly_count integer;
  v_job public.platform_alert_outbox;
  v_service_name text;
BEGIN
  IF p_now IS NULL THEN
    RAISE SQLSTATE 'PT400';
  END IF;

  -- Expired sending leases could already have been accepted by Resend. Never auto-resend.
  UPDATE public.platform_alert_outbox SET
    state = 'review',
    outcome = 'uncertain',
    lease_token = NULL,
    lease_until = NULL
  WHERE state = 'sending' AND lease_until <= p_now;

  SELECT * INTO v_cfg FROM public.platform_daily_config WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('quota_stopped', true, 'reason', 'missing_config');
  END IF;

  v_day_start := date_trunc('day', p_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_month_start := date_trunc('month', p_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

  SELECT count(*)::integer INTO v_daily_count
  FROM public.platform_alert_outbox
  WHERE state IN ('delivered', 'sending', 'review')
    AND created_at >= v_day_start
    AND created_at < v_day_start + interval '1 day';

  IF v_daily_count >= v_cfg.max_daily_emails THEN
    RETURN jsonb_build_object('quota_stopped', true, 'reason', 'daily_email_cap');
  END IF;

  SELECT count(*)::integer INTO v_monthly_count
  FROM public.platform_alert_outbox
  WHERE state IN ('delivered', 'sending', 'review')
    AND created_at >= v_month_start
    AND created_at < v_month_start + interval '1 month';

  IF v_monthly_count >= v_cfg.max_monthly_emails THEN
    RETURN jsonb_build_object('quota_stopped', true, 'reason', 'monthly_email_cap');
  END IF;

  SELECT * INTO v_job
  FROM public.platform_alert_outbox
  WHERE state IN ('pending', 'retry')
    AND next_attempt <= p_now
    AND channel = 'email'
    AND recipient = 'alerts@webpulseanalytics.tech'
    AND attempts < 4
  ORDER BY created_at, id
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.platform_alert_outbox SET
    state = 'sending',
    attempts = attempts + 1,
    lease_token = gen_random_uuid(),
    lease_until = p_now + interval '30 seconds'
  WHERE id = v_job.id
  RETURNING * INTO v_job;

  SELECT name INTO v_service_name FROM public.platform_daily_services WHERE id = v_job.service_id;

  RETURN jsonb_build_object(
    'id', v_job.id,
    'lease', v_job.lease_token,
    'service_id', v_job.service_id,
    'service_name', coalesce(v_service_name, v_job.service_id),
    'check_date', v_job.check_date,
    'transition', v_job.transition,
    'observed_at', v_job.observed_at,
    'reason_code', v_job.reason_code,
    'recipient', v_job.recipient
  );
END;
$$;

CREATE OR REPLACE FUNCTION wp_platform.finish_operator_alert(
  p_id uuid,
  p_lease uuid,
  p_outcome text,
  p_provider_id text DEFAULT NULL,
  p_now timestamptz DEFAULT clock_timestamp()
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_id IS NULL OR p_lease IS NULL OR p_now IS NULL
    OR p_outcome IS NULL OR p_outcome NOT IN ('accepted', 'temporary', 'rejected', 'uncertain') THEN
    RAISE SQLSTATE 'PT400';
  END IF;

  UPDATE public.platform_alert_outbox SET
    outcome = p_outcome,
    provider_message_id = CASE WHEN p_outcome = 'accepted' THEN p_provider_id ELSE provider_message_id END,
    lease_token = NULL,
    lease_until = NULL,
    state = CASE
      WHEN p_outcome = 'accepted' THEN 'delivered'
      WHEN p_outcome = 'uncertain' THEN 'review'
      WHEN p_outcome = 'temporary' AND attempts < 4 THEN 'retry'
      ELSE 'failed'
    END,
    next_attempt = p_now + make_interval(secs => 30 * (1 << greatest(0, attempts - 1)))
  WHERE id = p_id
    AND lease_token = p_lease
    AND state = 'sending'
    AND lease_until > p_now;

  RETURN FOUND;
END;
$$;

-- Owner-only manual resolution for uncertain sends placed in review.
CREATE OR REPLACE FUNCTION wp_platform.reconcile_operator_alert(
  p_id uuid,
  p_accepted boolean,
  p_provider_id text DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_id IS NULL OR p_accepted IS NULL THEN
    RAISE SQLSTATE 'PT400';
  END IF;
  UPDATE public.platform_alert_outbox SET
    state = CASE WHEN p_accepted THEN 'delivered' ELSE 'failed' END,
    outcome = CASE WHEN p_accepted THEN 'accepted' ELSE 'rejected' END,
    provider_message_id = CASE WHEN p_accepted THEN p_provider_id ELSE provider_message_id END
  WHERE id = p_id AND state = 'review';
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION
  wp_platform.take_operator_alert(timestamptz),
  wp_platform.finish_operator_alert(uuid, uuid, text, text, timestamptz),
  wp_platform.reconcile_operator_alert(uuid, boolean, text)
FROM PUBLIC, anon, authenticated, service_role, wp_platform_monitor;

GRANT EXECUTE ON FUNCTION
  wp_platform.take_operator_alert(timestamptz),
  wp_platform.finish_operator_alert(uuid, uuid, text, text, timestamptz)
TO wp_platform_monitor;


-- Phase 8 review fixes (forward-only):
-- 1. Track last_attempt_at on platform_alert_outbox so daily/monthly email caps
--    count when retries are actually sent, not only when rows were created.
-- 2. Add narrow wp_platform_reader NOLOGIN role granted only public.platform_daily_history
--    so status-web does not require service_role to read 90-day daily history.
-- 3. Pin operator-only safety: wp_platform_reader has zero table or write access.

ALTER TABLE public.platform_alert_outbox
  ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz;

DO $role$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'wp_platform_reader') THEN
    CREATE ROLE wp_platform_reader NOLOGIN NOINHERIT;
  END IF;
  IF EXISTS (
    SELECT FROM pg_roles
    WHERE rolname = 'wp_platform_reader'
      AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolcanlogin OR rolreplication)
  ) OR EXISTS (
    SELECT FROM pg_auth_members WHERE member = 'wp_platform_reader'::regrole
  ) THEN
    RAISE EXCEPTION 'Unsafe platform reader role';
  END IF;
END;
$role$;

GRANT EXECUTE ON FUNCTION public.platform_daily_history(integer, timestamptz)
  TO wp_platform_reader;

CREATE OR REPLACE FUNCTION wp_platform.take_operator_alert(
  p_now timestamptz DEFAULT clock_timestamp()
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cfg public.platform_daily_config;
  v_day_start timestamptz;
  v_month_start timestamptz;
  v_daily_count integer;
  v_monthly_count integer;
  v_job public.platform_alert_outbox;
  v_service_name text;
BEGIN
  IF p_now IS NULL THEN
    RAISE SQLSTATE 'PT400';
  END IF;

  -- Expired sending leases could already have been accepted by Resend. Never auto-resend.
  UPDATE public.platform_alert_outbox SET
    state = 'review',
    outcome = 'uncertain',
    lease_token = NULL,
    lease_until = NULL
  WHERE state = 'sending' AND lease_until <= p_now;

  SELECT * INTO v_cfg FROM public.platform_daily_config WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('quota_stopped', true, 'reason', 'missing_config');
  END IF;

  v_day_start := date_trunc('day', p_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_month_start := date_trunc('month', p_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

  SELECT count(*)::integer INTO v_daily_count
  FROM public.platform_alert_outbox
  WHERE state IN ('delivered', 'sending', 'review')
    AND coalesce(last_attempt_at, created_at) >= v_day_start
    AND coalesce(last_attempt_at, created_at) < v_day_start + interval '1 day';

  IF v_daily_count >= v_cfg.max_daily_emails THEN
    RETURN jsonb_build_object('quota_stopped', true, 'reason', 'daily_email_cap');
  END IF;

  SELECT count(*)::integer INTO v_monthly_count
  FROM public.platform_alert_outbox
  WHERE state IN ('delivered', 'sending', 'review')
    AND coalesce(last_attempt_at, created_at) >= v_month_start
    AND coalesce(last_attempt_at, created_at) < v_month_start + interval '1 month';

  IF v_monthly_count >= v_cfg.max_monthly_emails THEN
    RETURN jsonb_build_object('quota_stopped', true, 'reason', 'monthly_email_cap');
  END IF;

  SELECT * INTO v_job
  FROM public.platform_alert_outbox
  WHERE state IN ('pending', 'retry')
    AND next_attempt <= p_now
    AND channel = 'email'
    AND recipient = 'alerts@webpulseanalytics.tech'
    AND attempts < 4
  ORDER BY created_at, id
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.platform_alert_outbox SET
    state = 'sending',
    attempts = attempts + 1,
    last_attempt_at = p_now,
    lease_token = gen_random_uuid(),
    lease_until = p_now + interval '30 seconds'
  WHERE id = v_job.id
  RETURNING * INTO v_job;

  SELECT name INTO v_service_name FROM public.platform_daily_services WHERE id = v_job.service_id;

  RETURN jsonb_build_object(
    'id', v_job.id,
    'lease', v_job.lease_token,
    'service_id', v_job.service_id,
    'service_name', coalesce(v_service_name, v_job.service_id),
    'check_date', v_job.check_date,
    'transition', v_job.transition,
    'observed_at', v_job.observed_at,
    'reason_code', v_job.reason_code,
    'recipient', v_job.recipient
  );
END;
$$;

REVOKE ALL ON FUNCTION wp_platform.take_operator_alert(timestamptz)
  FROM PUBLIC, anon, authenticated, service_role, wp_platform_reader;
GRANT EXECUTE ON FUNCTION wp_platform.take_operator_alert(timestamptz)
  TO wp_platform_monitor;

-- Cloud only. Restricted PostgREST adapters for hosts without custom role JWTs.
-- Provision separate random 256-bit credentials out of band. Store only their digests.
CREATE TABLE wp_platform.gateway_keys (
  scope text PRIMARY KEY CHECK (scope IN ('history', 'monitor')),
  digest bytea NOT NULL UNIQUE CHECK (octet_length(digest) = 32)
);
ALTER TABLE wp_platform.gateway_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wp_platform.gateway_keys FROM PUBLIC, anon, authenticated, service_role, wp_platform_monitor, wp_platform_reader;
CREATE POLICY owner_only ON wp_platform.gateway_keys FOR ALL TO CURRENT_USER USING (true) WITH CHECK (true);

CREATE FUNCTION public.platform_daily_gateway(p_action text, p_args jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  token text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-wp-daily-key';
BEGIN
  IF token IS NULL OR length(token) <> 64 OR NOT EXISTS (
    SELECT 1 FROM wp_platform.gateway_keys
    WHERE scope = CASE WHEN p_action = 'history' THEN 'history' ELSE 'monitor' END
      AND digest = sha256(convert_to(token, 'UTF8'))
  ) THEN
    RAISE SQLSTATE '42501' USING MESSAGE = 'Forbidden';
  END IF;

  -- Never accept caller-supplied clocks, retention, maintenance or alert operations.
  CASE p_action
    WHEN 'history' THEN RETURN public.platform_daily_history(90);
    WHEN 'check_run_allowance' THEN RETURN wp_platform.check_run_allowance();
    WHEN 'acquire_run' THEN RETURN wp_platform.acquire_run((p_args->>'p_scheduled_at')::timestamptz);
    WHEN 'record_observation' THEN RETURN to_jsonb(wp_platform.record_observation(
      (p_args->>'p_check_date')::date, (p_args->>'p_lease_token')::uuid,
      p_args->>'p_service_id', (p_args->>'p_observed_at')::timestamptz,
      p_args->>'p_outcome', p_args->>'p_reason_code', (p_args->>'p_http_code')::integer,
      (p_args->>'p_latency_ms')::integer, (p_args->>'p_attempt_count')::integer
    ));
    WHEN 'finish_run' THEN RETURN to_jsonb(wp_platform.finish_run(
      (p_args->>'p_check_date')::date, (p_args->>'p_lease_token')::uuid,
      p_args->>'p_state', p_args->>'p_summary_code'
    ));
    WHEN 'prune_expired' THEN RETURN wp_platform.prune_expired();
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_daily_gateway(text, jsonb) FROM PUBLIC, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_daily_gateway(text, jsonb) TO anon;
