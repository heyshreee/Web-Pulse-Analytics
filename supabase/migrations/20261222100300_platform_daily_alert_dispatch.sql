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
