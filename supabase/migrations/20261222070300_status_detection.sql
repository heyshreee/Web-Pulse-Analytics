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
