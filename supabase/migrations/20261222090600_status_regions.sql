-- A pair shares a single capacity slot. Only one region can dial at a time.
ALTER TABLE public.status_jobs ADD COLUMN IF NOT EXISTS regional_first text,
  ADD COLUMN IF NOT EXISTS regional_taken boolean NOT NULL DEFAULT false;
ALTER TABLE public.status_checks ADD COLUMN IF NOT EXISTS regions jsonb;

CREATE OR REPLACE FUNCTION wp_status.claim_peer()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.status_jobs;
BEGIN
  SELECT a.* INTO j FROM public.status_jobs a JOIN public.status_monitors m ON m.id=a.monitor_id
    WHERE a.regional_first IS NOT NULL AND NOT a.regional_taken AND a.lease_until>clock_timestamp()
      AND a.version=m.version AND wp_status.eligible(m.id)
    ORDER BY a.lease_until LIMIT 1 FOR UPDATE OF m,a SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.status_jobs SET regional_taken=true,lease_token=gen_random_uuid(),authorized=false
    WHERE id=j.id RETURNING * INTO j;
  RETURN (SELECT jsonb_build_object('id',j.id,'token',j.lease_token,
    'budget',floor(extract(epoch FROM j.lease_until-clock_timestamp())*1000),
    'url',m.target_url,'challenge',m.challenge,'timeout',m.timeout_ms,'expected',m.expected_code)
    FROM public.status_monitors m WHERE m.id=j.monitor_id);
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.record_region(jid uuid,token uuid,result text,code integer,latency integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  j public.status_jobs;
  global_result text:='worker';
  failures text[]:=ARRAY['timeout','connection','unexpected_code','tls','oversize'];
BEGIN
  SELECT a.* INTO j FROM public.status_jobs a JOIN public.status_monitors m ON m.id=a.monitor_id
    WHERE a.id=jid AND a.lease_token=token AND a.version=m.version FOR UPDATE OF m,a;
  IF NOT FOUND OR j.lease_until<=clock_timestamp() OR NOT wp_status.eligible(j.monitor_id)
    OR result IS NULL OR (result<>ALL(failures) AND result NOT IN ('ok','worker','dns','unverified','blocked'))
    OR (NOT j.authorized AND result NOT IN ('worker','dns','unverified','blocked')) THEN RETURN false; END IF;
  IF result IN ('ok','unexpected_code') AND (code IS NULL OR (result='ok') IS DISTINCT FROM
    (SELECT expected_code=code FROM public.status_monitors WHERE id=j.monitor_id)) THEN RETURN false; END IF;
  IF j.regional_first IS NULL AND result IN ('dns','unverified','blocked') THEN
    -- Lost proof or an unsafe primary address must suspend the target before any peer attempt.
    UPDATE public.status_monitors SET enabled=false,verified_until=NULL WHERE id=j.monitor_id;
    INSERT INTO public.status_checks(monitor_id,scheduled_at,outcome,regions)
      VALUES(j.monitor_id,j.scheduled_at,result,jsonb_build_object('primary',result,'peer','skipped'));
    DELETE FROM public.status_jobs WHERE id=j.id;
    RETURN true;
  ELSIF j.regional_first IS NULL THEN
    -- Fence the first capability. Existing expiry handling finalizes an abandoned pair as a gap.
    UPDATE public.status_jobs SET regional_first=result,attempts=3,lease_token=NULL,authorized=false WHERE id=j.id;
    RETURN true;
  END IF;
  IF NOT j.regional_taken THEN RETURN false; END IF;
  IF result='ok' AND j.regional_first='ok' THEN global_result:='ok';
  ELSIF result=ANY(failures) AND j.regional_first=ANY(failures) THEN global_result:=result;
  ELSIF result IN ('dns','unverified','blocked') OR j.regional_first IN ('dns','unverified','blocked') THEN
    global_result:=CASE WHEN result IN ('dns','unverified','blocked') THEN result ELSE j.regional_first END;
    UPDATE public.status_monitors SET enabled=false,verified_until=NULL WHERE id=j.monitor_id;
  END IF;
  INSERT INTO public.status_checks(monitor_id,scheduled_at,outcome,http_code,latency_ms,regions)
    VALUES(j.monitor_id,j.scheduled_at,global_result,CASE WHEN global_result=result THEN code END,
      CASE WHEN global_result=result THEN latency END,jsonb_build_object('primary',j.regional_first,'peer',result));
  DELETE FROM public.status_jobs WHERE id=j.id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.region_gap() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  SELECT jsonb_build_object('primary',regional_first,'peer','missing') INTO NEW.regions FROM public.status_jobs
    WHERE monitor_id=NEW.monitor_id AND scheduled_at=NEW.scheduled_at AND regional_first IS NOT NULL;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER status_region_gap BEFORE INSERT ON public.status_checks FOR EACH ROW
  WHEN (NEW.outcome='worker' AND NEW.regions IS NULL) EXECUTE FUNCTION wp_status.region_gap();
REVOKE ALL ON FUNCTION wp_status.claim_peer(),wp_status.record_region(uuid,uuid,text,integer,integer),wp_status.region_gap()
  FROM PUBLIC,anon,authenticated,service_role,wp_status_dispatch;
GRANT EXECUTE ON FUNCTION wp_status.claim_peer(),wp_status.record_region(uuid,uuid,text,integer,integer) TO wp_status_worker;

CREATE OR REPLACE FUNCTION public.status_checks_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  page uuid;
  size integer := coalesce((p_data->>'limit')::integer,50);
  cursor_id uuid := (p_data->>'cursor')::uuid;
  anchor timestamptz;
  items jsonb;
BEGIN
  IF p_action IS DISTINCT FROM 'monitor.checks' OR size NOT BETWEEN 1 AND 100 THEN RAISE SQLSTATE 'PT400'; END IF;
  SELECT page_id INTO page FROM public.status_monitors WHERE id=p_id;
  PERFORM public.status_access(p_actor,NULL,page,true);
  IF cursor_id IS NOT NULL THEN
    SELECT scheduled_at INTO anchor FROM public.status_checks WHERE id=cursor_id AND monitor_id=p_id;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT400'; END IF;
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY scheduled_at DESC),'[]') INTO items FROM (
    SELECT id, monitor_version, interval_seconds, scheduled_at, observed_at, outcome, http_code, latency_ms, maintenance, slots, regions
    FROM public.status_checks WHERE monitor_id=p_id AND (anchor IS NULL OR scheduled_at<anchor)
    ORDER BY scheduled_at DESC LIMIT size+1
  ) c;
  RETURN jsonb_build_object('items',items-size,'next_cursor',
    CASE WHEN jsonb_array_length(items)>size THEN items->(size-1)->>'id' END);
END;
$$;
REVOKE ALL ON FUNCTION public.status_checks_api(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_checks_api(uuid,text,uuid,jsonb) TO service_role;
