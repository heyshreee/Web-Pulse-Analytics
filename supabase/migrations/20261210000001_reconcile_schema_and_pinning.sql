-- ============================================================================
-- Migration: Reconcile Live Schema Drift, Project Pinning & Max Features
-- File: 20261210000001_reconcile_schema_and_pinning.sql
--
-- Strictly additive, idempotent, and production-safe:
--   * Uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / DROP POLICY IF EXISTS
--   * Never executes DROP TABLE, DROP COLUMN, DROP DATABASE, or TRUNCATE
--   * Preserves all existing data in brjltpxgthgjiaufycvc
-- ============================================================================

-- 1. Ensure extensions schema & pgcrypto extension exist
DO $$
BEGIN
    CREATE SCHEMA IF NOT EXISTS extensions;
EXCEPTION
    WHEN insufficient_privilege THEN NULL;
END $$;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 2. Reconcile public.projects (pinning + runtime settings/plan columns)
--    Live brjltpxgthgjiaufycvc already has nullable is_pinned boolean default false;
--    backfill NULLs safely before enforcing NOT NULL + DEFAULT FALSE.
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS is_pinned boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS timezone text DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS notifications jsonb DEFAULT '{"trafficSpikes":true,"weeklyDigest":false}'::jsonb,
  ADD COLUMN IF NOT EXISTS plan text;

UPDATE public.projects
SET is_pinned = false
WHERE is_pinned IS NULL;

ALTER TABLE public.projects
  ALTER COLUMN is_pinned SET DEFAULT false,
  ALTER COLUMN is_pinned SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_projects_user_pinned
  ON public.projects (user_id, is_pinned, created_at DESC);

-- 3. Reconcile public.users profile, preference, integration & storage columns
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS bio text,
  ADD COLUMN IF NOT EXISTS timezone text DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS language text DEFAULT 'en-US',
  ADD COLUMN IF NOT EXISTS job_title text,
  ADD COLUMN IF NOT EXISTS notification_preferences jsonb DEFAULT '{"email":true,"email_reports":true,"browser":true,"security":true,"marketing":false}'::jsonb,
  ADD COLUMN IF NOT EXISTS linked_accounts jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS storage_used bigint DEFAULT 0,
  ADD COLUMN IF NOT EXISTS storage_limit bigint DEFAULT 1073741824;

-- 4. Reconcile public.visitors (user_id + session_id uniqueness for ON CONFLICT)
ALTER TABLE public.visitors
  ADD COLUMN IF NOT EXISTS user_id uuid;

CREATE INDEX IF NOT EXISTS visitors_user_id_idx
  ON public.visitors (user_id);

CREATE UNIQUE INDEX IF NOT EXISTS visitors_session_id_key
  ON public.visitors (session_id);

-- 5. Reconcile public.page_views (user_id scoping)
ALTER TABLE public.page_views
  ADD COLUMN IF NOT EXISTS user_id uuid;

CREATE INDEX IF NOT EXISTS page_views_user_id_idx
  ON public.page_views (user_id);

-- 6. Reconcile public.notifications (is_read used by server + V1/V2 clients)
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'notifications'
          AND column_name = 'read'
    ) THEN
        UPDATE public.notifications
        SET is_read = COALESCE(read, false)
        WHERE is_read = false AND read = true;
    END IF;
END $$;

-- 7. Reconcile public.activity_logs & public.audit_logs runtime columns
ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS details text,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'success',
  ADD COLUMN IF NOT EXISTS ip_address text,
  ADD COLUMN IF NOT EXISTS session_id text,
  ADD COLUMN IF NOT EXISTS resource text,
  ADD COLUMN IF NOT EXISTS user_agent text;

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;

-- Clean up duplicate SELECT policy introduced across 20261008000001 and 20261130000001
DROP POLICY IF EXISTS "Users can view own audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Users can view their own audit logs" ON public.audit_logs;
CREATE POLICY "Users can view their own audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 8. Ensure updated_at triggers exist on tables created in 20261130000001
DROP TRIGGER IF EXISTS trigger_webhooks_updated_at ON public.webhooks;
CREATE TRIGGER trigger_webhooks_updated_at
BEFORE UPDATE ON public.webhooks
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS trigger_custom_dashboards_updated_at ON public.custom_dashboards;
CREATE TRIGGER trigger_custom_dashboards_updated_at
BEFORE UPDATE ON public.custom_dashboards
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 9. Align public.plans 'max' row features & description with canonical config
--    (25 projects, 2,000,000 events/mo, 50 origins, 5s refresh, 25 team members, 500 reports)
UPDATE public.plans
SET
  description = 'Full analytics capabilities, beta and invitation-only alpha access.',
  features = '["25 Projects", "50 Verified Origins per project", "2,000,000 events/mo (shared)", "Up to 365-day data retention", "5 sec refresh", "25 Team members (Owner/Admin/Analyst/Viewer)", "500 shared reports/mo (up to 365d expiry)", "Organization analytics, Audit logs & Webhooks", "V2 Beta & Alpha access"]'::jsonb,
  updated_at = now()
WHERE id = 'max';
