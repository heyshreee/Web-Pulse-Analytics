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
