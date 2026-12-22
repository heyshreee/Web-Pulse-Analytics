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
