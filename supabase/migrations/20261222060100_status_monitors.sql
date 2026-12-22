-- Configuration only. No client can set verification or enable a probe.
CREATE TABLE IF NOT EXISTS public.status_monitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  component_id uuid NOT NULL,
  FOREIGN KEY (page_id,component_id) REFERENCES public.status_components(page_id,id) DEFERRABLE INITIALLY DEFERRED,
  target_url text NOT NULL CHECK (length(target_url) <= 2048 AND target_url ~ '^https?://[a-z0-9.-]+/[^?#]*$'),
  interval_seconds integer NOT NULL CHECK (interval_seconds IN (30,60,300)),
  expected_code integer NOT NULL DEFAULT 200 CHECK (expected_code BETWEEN 100 AND 599),
  timeout_ms integer NOT NULL DEFAULT 5000 CHECK (timeout_ms BETWEEN 500 AND 10000),
  version integer NOT NULL DEFAULT 1,
  challenge uuid NOT NULL DEFAULT gen_random_uuid(),
  challenge_expires_at timestamptz NOT NULL DEFAULT now()+interval '1 hour',
  verified_until timestamptz,
  enabled boolean NOT NULL DEFAULT false CHECK (NOT enabled)
);
CREATE INDEX IF NOT EXISTS status_monitors_component_idx ON public.status_monitors(page_id,component_id);

CREATE OR REPLACE FUNCTION public.status_monitors_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  page uuid;
  component uuid;
  org uuid;
  policy jsonb;
  monitor public.status_monitors;
  changed boolean;
  cadence integer;
BEGIN
  IF p_action='monitor.list' THEN
    page := p_id;
  ELSIF p_action='monitor.create' THEN
    component := (p_data->>'componentId')::uuid;
    SELECT page_id INTO page FROM public.status_components WHERE id=component;
  ELSE
    SELECT page_id INTO page FROM public.status_monitors WHERE id=p_id;
  END IF;
  policy := public.status_access(p_actor,NULL,page,true);
  SELECT organization_id INTO org FROM public.status_pages WHERE id=page;
  IF p_action='monitor.list' THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY id),'[]') FROM public.status_monitors m WHERE page_id=page);
  END IF;
  IF p_action<>'monitor.create' THEN
    SELECT * INTO monitor FROM public.status_monitors WHERE page_id=page AND id=p_id;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
  END IF;
  IF p_action IN ('monitor.create','monitor.edit') THEN
    cadence := coalesce((p_data->>'intervalSeconds')::integer,monitor.interval_seconds);
    IF jsonb_typeof(policy->'minInterval') IS DISTINCT FROM 'number'
       OR (policy->>'minInterval')::integer NOT IN (30,60,300)
       OR cadence < (policy->>'minInterval')::integer THEN RAISE SQLSTATE 'PT403'; END IF;
  END IF;
  CASE p_action
    WHEN 'monitor.get' THEN RETURN to_jsonb(monitor);
    WHEN 'monitor.create' THEN
      PERFORM 1 FROM public.status_components WHERE id=component AND page_id=page;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
      IF jsonb_typeof(policy->'monitors') IS DISTINCT FROM 'number'
        OR (SELECT count(*) FROM public.status_monitors m JOIN public.status_pages p ON p.id=m.page_id
          WHERE p.organization_id=org AND p.archived_at IS NULL) >= (policy->>'monitors')::integer
        THEN RAISE SQLSTATE 'PT409'; END IF;
      INSERT INTO public.status_monitors(page_id,component_id,target_url,interval_seconds,expected_code,timeout_ms)
        VALUES(page,component,p_data->>'targetUrl',cadence,coalesce((p_data->>'expectedCode')::integer,200),
          coalesce((p_data->>'timeoutMs')::integer,5000)) RETURNING * INTO monitor;
    WHEN 'monitor.edit','monitor.challenge' THEN
      changed := p_action='monitor.challenge' OR
        (p_data ? 'targetUrl' AND p_data->>'targetUrl'<>monitor.target_url);
      UPDATE public.status_monitors SET
        target_url=coalesce(p_data->>'targetUrl',target_url),
        interval_seconds=coalesce(cadence,interval_seconds),
        expected_code=coalesce((p_data->>'expectedCode')::integer,expected_code),
        timeout_ms=coalesce((p_data->>'timeoutMs')::integer,timeout_ms),
        version=version+1, enabled=false,
        challenge=CASE WHEN changed THEN gen_random_uuid() ELSE challenge END,
        challenge_expires_at=CASE WHEN changed THEN now()+interval '1 hour' ELSE challenge_expires_at END,
        verified_until=CASE WHEN changed THEN NULL ELSE verified_until END
        WHERE id=p_id RETURNING * INTO monitor;
    WHEN 'monitor.delete' THEN DELETE FROM public.status_monitors WHERE id=p_id;
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
  PERFORM public.status_record(p_actor,page,p_action,monitor.id);
  IF p_action='monitor.delete' THEN RETURN jsonb_build_object('id',monitor.id); END IF;
  RETURN to_jsonb(monitor);
END;
$$;

DO $policies$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['status_monitors'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',tab);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role',tab);
    EXECUTE format('DROP POLICY IF EXISTS api_only ON public.%I',tab);
    EXECUTE format('CREATE POLICY api_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',tab);
  END LOOP;
END;
$policies$;

REVOKE ALL ON FUNCTION public.status_monitors_api(uuid,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.status_monitors_api(uuid,text,uuid,jsonb) TO service_role;
