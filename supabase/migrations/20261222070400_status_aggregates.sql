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
