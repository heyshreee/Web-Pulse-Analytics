-- ============================================================================
-- WebPulse Analytics — Community Edition Core Database Bootstrap (PG 17)
-- ============================================================================
-- Reproducible core schema for independent self-hosted Community Edition
-- (`CLOUD_MODE=false`). Excludes commercial tables (`plans`, `payments`,
-- `coupons`, `admin_offers`, `payment_orders`, `coupon_redemptions`).
-- ============================================================================

DO $$
BEGIN
    CREATE SCHEMA IF NOT EXISTS extensions;
EXCEPTION
    WHEN insufficient_privilege THEN NULL;
END $$;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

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

CREATE TABLE IF NOT EXISTS public.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    password_hash text,
    name text,
    role text NOT NULL DEFAULT 'user',
    is_verified boolean NOT NULL DEFAULT false,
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
    notification_preferences jsonb DEFAULT '{}'::jsonb,
    linked_accounts jsonb DEFAULT '{}'::jsonb,
    storage_used bigint DEFAULT 0,
    storage_limit bigint,
    alpha_revoked boolean NOT NULL DEFAULT false,
    alpha_flags jsonb NOT NULL DEFAULT '{}'::jsonb,
    telegram_chat_id text,
    telegram_bot_token text,
    telegram_notifications_enabled boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token_id text NOT NULL UNIQUE,
    purpose text NOT NULL DEFAULT 'session',
    user_agent text,
    ip text,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.projects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    owner_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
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
    share_token text,
    is_public_shared boolean NOT NULL DEFAULT false,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('owner', 'admin', 'editor', 'analyst', 'viewer')),
    status text NOT NULL DEFAULT 'active',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(project_id, user_id)
);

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

CREATE TABLE IF NOT EXISTS public.project_settings (
    project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
    tracking_enabled boolean NOT NULL DEFAULT true,
    anonymize_ip boolean NOT NULL DEFAULT true,
    respect_dnt boolean NOT NULL DEFAULT true,
    session_timeout_minutes integer NOT NULL DEFAULT 30,
    retention_days integer CHECK (retention_days BETWEEN 1 AND 3650),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.visitors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid,
    project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
    session_id text UNIQUE,
    lat double precision,
    lng double precision,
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

CREATE TABLE IF NOT EXISTS public.ingested_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    event_id text NOT NULL,
    month text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(project_id, event_id)
);

CREATE TABLE IF NOT EXISTS public.api_keys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    name text NOT NULL,
    key_prefix text NOT NULL,
    key_hash text NOT NULL UNIQUE,
    last_used_at timestamptz,
    expires_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.counters (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    key text NOT NULL DEFAULT 'visits',
    count bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(project_id, key)
);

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

CREATE TABLE IF NOT EXISTS public.notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title text NOT NULL,
    message text NOT NULL,
    type text NOT NULL DEFAULT 'info',
    is_read boolean NOT NULL DEFAULT false,
    action_url text,
    created_at timestamptz NOT NULL DEFAULT now()
);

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

CREATE TABLE IF NOT EXISTS public.alpha_feature_usage (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    feature_key text NOT NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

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

CREATE UNIQUE INDEX IF NOT EXISTS idx_usages_project_month_unique
  ON public.usages(project_id, month)
  WHERE project_id IS NOT NULL AND month IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_project_tracking_ids_project_status
  ON public.project_tracking_ids(project_id, status);

CREATE INDEX IF NOT EXISTS idx_project_tracking_ids_tracking_id
  ON public.project_tracking_ids(tracking_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_project_tracking_ids_one_primary
  ON public.project_tracking_ids(project_id)
  WHERE is_primary = true AND status = 'active';


CREATE INDEX IF NOT EXISTS projects_owner ON public.projects(user_id);
CREATE INDEX IF NOT EXISTS views_by_project ON public.page_views(project_id, viewed_at);
CREATE INDEX IF NOT EXISTS events_by_project ON public.events(project_id, occurred_at);
CREATE INDEX IF NOT EXISTS visitors_by_project ON public.visitors(project_id, last_seen_at);
CREATE INDEX IF NOT EXISTS sessions_by_user ON public.user_sessions(user_id, expires_at);
CREATE INDEX IF NOT EXISTS origins_lookup ON public.project_origins(origin, status);

-- The Express API is the sole data boundary. No browser role may read raw rows.
DO $policies$
DECLARE
  tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY[
    'users', 'user_sessions', 'projects', 'project_members',
    'project_invitations', 'project_origins', 'project_settings', 'visitors',
    'sessions', 'page_views', 'events', 'analytics_daily',
    'ingested_events', 'api_keys', 'counters', 'usages',
    'activity_logs', 'audit_logs', 'notifications', 'shared_reports',
    'alpha_feature_usage', 'webhooks', 'webhook_deliveries', 'project_tracking_ids'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', tab);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', tab);
    EXECUTE format('DROP POLICY IF EXISTS api_only ON public.%I', tab);
    EXECUTE format('CREATE POLICY api_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', tab);
  END LOOP;
  FOREACH tab IN ARRAY ARRAY['users','projects','project_settings','project_origins','webhooks'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS touch_updated_at ON public.%I', tab);
    EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.%I
                    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at()', tab);
  END LOOP;
END;
$policies$;
GRANT USAGE ON SEQUENCE public.analytics_daily_id_seq, public.events_id_seq, public.ingested_events_id_seq TO service_role;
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


GRANT USAGE ON SCHEMA extensions TO service_role;
REVOKE ALL ON FUNCTION public.increment_project_counter(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_project_counter(uuid) TO service_role;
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


-- Community atomic project creation (p_enforce_quota := false by default in Community core)
CREATE OR REPLACE FUNCTION public.create_project_with_quota(
    p_user_id uuid,
    p_name text,
    p_tracking_id text,
    p_allowed_origins text DEFAULT NULL,
    p_description text DEFAULT NULL,
    p_enforce_quota boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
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

    IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user_id) THEN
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

    INSERT INTO public.projects (name, user_id, owner_id, tracking_id, allowed_origins, description)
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
                project_id, origin, hostname, status, verification_method, verification_token
            )
            VALUES (
                v_project.id, v_origin, v_host, 'pending', 'dns_txt', encode(extensions.gen_random_bytes(16), 'hex')
            )
            ON CONFLICT (project_id, origin) DO NOTHING;
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'allowed', true,
        'project', pg_catalog.to_jsonb(v_project),
        'plan', NULL,
        'limit', NULL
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
    p_limit := NULL;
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
        SELECT project_id, retention_days AS effective_retention_days
        FROM public.project_settings WHERE retention_days IS NOT NULL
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
