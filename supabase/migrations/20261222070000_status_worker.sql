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
