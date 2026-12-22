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
