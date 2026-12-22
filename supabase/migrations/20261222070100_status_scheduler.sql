-- Worker-only definer functions. No table rights, customer session or service key.
CREATE OR REPLACE FUNCTION wp_status.eligible(mid uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT EXISTS (
    SELECT FROM public.status_monitors m
    JOIN public.status_pages p ON p.id=m.page_id AND p.archived_at IS NULL
    JOIN public.organizations o ON o.id=p.organization_id
    JOIN public.users u ON u.id=o.owner_id
    WHERE m.id=mid AND u.custom_limits #> '{features,status_pages}'='true'::jsonb
      AND u.custom_limits #> '{status,minInterval}' IN ('30','60','300')
      AND m.interval_seconds >= (u.custom_limits #>> '{status,minInterval}')::integer
      AND jsonb_typeof(u.custom_limits #> '{status,monitors}')='number'
      AND (SELECT count(*) FROM public.status_monitors x JOIN public.status_pages y ON x.page_id=y.id
        WHERE y.organization_id=o.id AND y.archived_at IS NULL) <= (u.custom_limits #>> '{status,monitors}')::numeric
      AND greatest(m.verified_until,m.challenge_expires_at)>statement_timestamp()
  );
$$;

CREATE OR REPLACE FUNCTION wp_status.invalidate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.version<>OLD.version THEN
    DELETE FROM public.status_jobs WHERE monitor_id=OLD.id;
    NEW.next_due_at := clock_timestamp();
    NEW.failures := 0;
    NEW.recoveries := 0;
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER status_invalidate BEFORE UPDATE OF version ON public.status_monitors
  FOR EACH ROW EXECUTE FUNCTION wp_status.invalidate();

CREATE OR REPLACE FUNCTION wp_status.schedule()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  item record;
  at_time timestamptz := clock_timestamp();
  skipped integer;
  slot timestamptz;
  total integer := 0;
BEGIN
  -- Expire abandoned work before advancing the same monitor.
  FOR item IN SELECT j.* FROM public.status_jobs j JOIN public.status_monitors m ON j.monitor_id=m.id
    WHERE j.deadline<=at_time OR (j.lease_until<=at_time AND j.attempts>=3)
    ORDER BY j.deadline LIMIT 64 FOR UPDATE OF m,j SKIP LOCKED
  LOOP
    INSERT INTO public.status_checks(monitor_id,scheduled_at,outcome) VALUES(item.monitor_id,item.scheduled_at,'worker');
    DELETE FROM public.status_jobs WHERE id=item.id;
  END LOOP;
  FOR item IN SELECT m.*,p.organization_id FROM public.status_monitors m JOIN public.status_pages p ON m.page_id=p.id
    WHERE m.next_due_at<=at_time AND p.archived_at IS NULL AND wp_status.eligible(m.id)
      AND NOT EXISTS(SELECT FROM public.status_jobs WHERE monitor_id=m.id)
    ORDER BY m.next_due_at,m.id LIMIT 64 FOR UPDATE OF m SKIP LOCKED
  LOOP
    skipped := floor(extract(epoch FROM at_time-item.next_due_at)/item.interval_seconds)::integer;
    slot := item.next_due_at+make_interval(secs=>skipped*item.interval_seconds);
    IF skipped>0 THEN
      INSERT INTO public.status_checks(monitor_id,scheduled_at,outcome,slots)
        VALUES(item.id,item.next_due_at,'missed',skipped);
    END IF;
    INSERT INTO public.status_jobs(monitor_id,version,organization_id,hostname,scheduled_at,deadline)
      VALUES(item.id,item.version,item.organization_id,split_part(item.target_url,'/',3),slot,
        slot+make_interval(secs=>item.interval_seconds));
    UPDATE public.status_monitors SET next_due_at=slot+make_interval(secs=>item.interval_seconds) WHERE id=item.id;
    total := total+1;
  END LOOP;
  RETURN total;
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.claim()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  job public.status_jobs;
  at_time timestamptz;
BEGIN
  -- Serialize only the global capacity decision, never network I/O.
  PERFORM pg_advisory_xact_lock(82119,2);
  at_time := clock_timestamp();
  IF (SELECT count(*) FROM public.status_jobs WHERE lease_until>at_time)>=12 THEN RETURN NULL; END IF;
  SELECT j.* INTO job FROM public.status_jobs j JOIN public.status_monitors m ON m.id=j.monitor_id
    WHERE j.available_at<=at_time AND j.deadline>at_time AND j.attempts<3
      AND (j.lease_until IS NULL OR j.lease_until<=at_time) AND j.version=m.version
      AND (SELECT count(*) FROM public.status_jobs a WHERE a.lease_until>at_time AND a.hostname=j.hostname)<2
      AND (SELECT count(*) FROM public.status_jobs a WHERE a.lease_until>at_time AND a.organization_id=j.organization_id)<4
      AND wp_status.eligible(m.id)
    ORDER BY j.scheduled_at,j.id LIMIT 1 FOR UPDATE OF m,j SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.status_jobs SET lease_token=gen_random_uuid(),authorized=false,attempts=attempts+1,
    lease_until=least(deadline,at_time+interval '18 seconds') WHERE id=job.id RETURNING * INTO job;
  RETURN (SELECT jsonb_build_object('id',job.id,'token',job.lease_token,
    'budget',floor(extract(epoch FROM job.lease_until-clock_timestamp())*1000),
    'url',m.target_url,'challenge',m.challenge,'timeout',m.timeout_ms,'expected',m.expected_code)
    FROM public.status_monitors m WHERE m.id=job.monitor_id);
END;
$$;

-- Fence the dial against lease loss, edits and revocation during DNS resolution.
CREATE OR REPLACE FUNCTION wp_status.authorize(jid uuid, token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE job public.status_jobs;
BEGIN
  SELECT j.* INTO job FROM public.status_jobs j JOIN public.status_monitors m ON m.id=j.monitor_id
    WHERE j.id=jid AND j.lease_token=token AND m.version=j.version AND NOT j.authorized FOR UPDATE OF m,j;
  IF NOT FOUND OR job.lease_until<=clock_timestamp() OR NOT wp_status.eligible(job.monitor_id) THEN RETURN false; END IF;
  UPDATE public.status_jobs SET authorized=true WHERE id=jid;
  UPDATE public.status_monitors SET enabled=true,verified_until=clock_timestamp()+interval '1 hour'
    WHERE id=job.monitor_id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.complete(jid uuid, token uuid, result text, code integer, latency integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  job public.status_jobs;
  at_time timestamptz;
BEGIN
  SELECT j.* INTO job FROM public.status_jobs j JOIN public.status_monitors m ON m.id=j.monitor_id
    WHERE j.id=jid AND j.lease_token=token AND m.version=j.version FOR UPDATE OF m,j;
  at_time := clock_timestamp();
  IF NOT FOUND OR job.lease_until<=at_time OR NOT wp_status.eligible(job.monitor_id) THEN RETURN false; END IF;
  IF result='worker' AND job.attempts<3 AND at_time+interval '3 seconds'<job.deadline THEN
    UPDATE public.status_jobs SET lease_until=NULL,lease_token=NULL,
      available_at=at_time+make_interval(secs=>job.attempts+random()) WHERE id=job.id;
    RETURN true;
  END IF;
  IF result='missed' THEN RAISE SQLSTATE 'PT400'; END IF;
  IF result IN ('dns','blocked','unverified') THEN
    UPDATE public.status_monitors SET enabled=false, verified_until=NULL WHERE id=job.monitor_id;
  ELSIF result<>'worker' THEN
    IF NOT job.authorized THEN RETURN false; END IF;
    IF result IN ('ok','unexpected_code') AND (code IS NULL OR (result='ok') IS DISTINCT FROM
      (SELECT expected_code=code FROM public.status_monitors WHERE id=job.monitor_id)) THEN RAISE SQLSTATE 'PT400'; END IF;
  END IF;
  INSERT INTO public.status_checks(monitor_id,scheduled_at,outcome,http_code,latency_ms)
    VALUES(job.monitor_id,job.scheduled_at,result,code,latency);
  DELETE FROM public.status_jobs WHERE id=job.id;
  RETURN true;
END;
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wp_status FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION wp_status.schedule(),wp_status.claim(),wp_status.authorize(uuid,uuid),
  wp_status.complete(uuid,uuid,text,integer,integer) TO wp_status_worker;
