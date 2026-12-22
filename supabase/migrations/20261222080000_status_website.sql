-- Same publication gate and statement snapshot for metadata, health and timelines.
ALTER TABLE public.status_pages ADD COLUMN IF NOT EXISTS monogram text
  CHECK (monogram ~ '^[A-Z0-9]{1,3}$');

CREATE OR REPLACE FUNCTION public.status_site(p_slug text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE
  summary jsonb := public.status_snapshot(p_slug,'summary',25,NULL);
  components jsonb := public.status_public_api(p_slug,'components',50,(p_data->>'components')::uuid);
  page public.status_pages;
  items jsonb;
  stale boolean;
BEGIN
  SELECT * INTO STRICT page FROM public.status_pages WHERE slug=p_slug AND published AND archived_at IS NULL;
  WITH readings AS (
    SELECT c.id, c.name, c.position,
      max(r.observed_at) FILTER (WHERE r.outcome IN ('ok','unexpected_code','connection','tls','timeout','oversize')) AS observed,
      bool_or(coalesce(r.scheduled_at<now()-make_interval(secs=>2*m.interval_seconds),false)) AS outdated,
      bool_and(coalesce(m.enabled AND m.verified_until>now() AND r.outcome='ok'
        AND r.scheduled_at BETWEEN now()-make_interval(secs=>2*m.interval_seconds) AND now(),false)) AS healthy
    FROM public.status_components c LEFT JOIN public.status_monitors m ON c.id=m.component_id
    LEFT JOIN LATERAL (
      SELECT scheduled_at,observed_at,outcome FROM public.status_checks
        WHERE monitor_id=m.id AND monitor_version=m.version ORDER BY scheduled_at DESC LIMIT 1
    ) r ON true
    WHERE c.page_id=page.id AND c.visible GROUP BY c.id
  ), levels AS (
    SELECT r.*,
      (SELECT max(CASE i.severity WHEN 'critical' THEN 4 WHEN 'major' THEN 3 ELSE 2 END)
        FROM public.status_incident_components l JOIN public.status_incidents i ON i.id=l.incident_id
        WHERE l.component_id=r.id AND i.visible AND i.resolved_at IS NULL AND public.status_event_visible(i.id,NULL)) AS severity,
      EXISTS (SELECT FROM public.status_maintenance_components l JOIN public.status_maintenance w ON w.id=l.maintenance_id
        WHERE l.component_id=r.id AND w.visible AND w.starts_at<=now() AND w.ends_at>now()
          AND public.status_event_visible(NULL,w.id)) AS planned
    FROM readings r
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'last_observation_at',observed,'stale',outdated,
    'status',CASE WHEN severity=4 THEN 'major_outage' WHEN severity=3 THEN 'partial_outage'
      WHEN severity=2 THEN 'degraded' WHEN planned THEN 'maintenance' WHEN healthy THEN 'operational' ELSE 'unknown' END)
    ORDER BY position,id) FILTER (WHERE id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(components->'items') x)),'[]'),
    coalesce(bool_or(outdated),false) INTO items,stale FROM levels;
  RETURN jsonb_build_object(
    'summary',summary||jsonb_build_object('monogram',page.monogram,'stale',stale),
    'components',components||jsonb_build_object('items',items),
    'history',public.status_snapshot(p_slug,'history',90,NULL)->'items',
    'incidents',public.status_public_api(p_slug,'incidents',10,(p_data->>'incidents')::uuid),
    'maintenance',public.status_public_api(p_slug,'maintenance',20,(p_data->>'maintenance')::uuid)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.status_site(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_site(text,jsonb) TO service_role;

-- Only active, enabled organizations. Never return the owner's policy object.
CREATE OR REPLACE FUNCTION public.status_workspaces(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'role',m.role,
    'intervals',CASE u.custom_limits #> '{status,minInterval}'
      WHEN '30'::jsonb THEN '[30,60,300]'::jsonb WHEN '60'::jsonb THEN '[60,300]'::jsonb
      WHEN '300'::jsonb THEN '[300]'::jsonb ELSE '[]'::jsonb END) ORDER BY o.name,o.id),'[]')
    FROM public.organizations o JOIN public.organization_members m ON m.organization_id=o.id
    JOIN public.users u ON u.id=o.owner_id
    WHERE p_action='workspace.list' AND m.user_id=p_actor AND m.status='active'
      AND (m.role<>'owner' OR o.owner_id=p_actor)
      AND u.custom_limits #> '{features,status_pages}'='true'::jsonb;
$$;

CREATE OR REPLACE FUNCTION public.status_branding(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  result:=public.status_pages_api(p_actor,p_action,p_id,p_data);
  IF p_action IN ('page.create','page.edit') AND p_data ? 'monogram' THEN
    UPDATE public.status_pages AS p SET monogram=nullif(p_data->>'monogram','')
      WHERE id=(result->>'id')::uuid RETURNING to_jsonb(p) INTO result;
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.status_workspaces(uuid,text,uuid,jsonb),public.status_branding(uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_workspaces(uuid,text,uuid,jsonb),public.status_branding(uuid,text,uuid,jsonb)
  TO service_role;
