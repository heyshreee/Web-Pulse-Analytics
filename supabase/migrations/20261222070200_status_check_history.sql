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
    SELECT id, monitor_version, interval_seconds, scheduled_at, observed_at, outcome, http_code, latency_ms, maintenance, slots
    FROM public.status_checks WHERE monitor_id=p_id AND (anchor IS NULL OR scheduled_at<anchor)
    ORDER BY scheduled_at DESC LIMIT size+1
  ) c;
  RETURN jsonb_build_object('items',items-size,'next_cursor',
    CASE WHEN jsonb_array_length(items)>size THEN items->(size-1)->>'id' END);
END;
$$;
REVOKE ALL ON FUNCTION public.status_checks_api(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_checks_api(uuid,text,uuid,jsonb) TO service_role;
