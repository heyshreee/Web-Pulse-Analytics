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
