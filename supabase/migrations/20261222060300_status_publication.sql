CREATE OR REPLACE FUNCTION public.status_event_visible(p_incident uuid,p_maintenance uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT coalesce(bool_and(c.visible),false) FROM public.status_components c
    JOIN (
      SELECT component_id FROM public.status_incident_components WHERE incident_id=p_incident
      UNION ALL
      SELECT component_id FROM public.status_maintenance_components WHERE maintenance_id=p_maintenance
    ) links ON c.id=links.component_id;
$$;

-- Read one statement snapshot. Never return raw rows or the private revision:
-- changes to hidden components and notes must not alter the public ETag.
CREATE OR REPLACE FUNCTION public.status_public_api(p_slug text,p_section text,p_limit integer,p_cursor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  page public.status_pages;
  items jsonb;
  anchor_time timestamptz;
  anchor_position integer;
  overall text;
BEGIN
  SELECT p.* INTO page FROM public.status_pages p
    JOIN public.organizations o ON o.id=p.organization_id JOIN public.users u ON u.id=o.owner_id
    WHERE p.slug=p_slug AND p.published AND p.archived_at IS NULL
      AND u.custom_limits #> '{features,status_pages}'='true'::jsonb;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE SQLSTATE 'PT400'; END IF;

  IF p_section='summary' THEN
    SELECT CASE max(level)
      WHEN 4 THEN 'major_outage' WHEN 3 THEN 'partial_outage' WHEN 2 THEN 'degraded'
      WHEN 1 THEN 'maintenance' ELSE 'unknown' END INTO overall
    FROM (
      SELECT CASE i.severity WHEN 'critical' THEN 4 WHEN 'major' THEN 3 ELSE 2 END AS level
        FROM public.status_incidents i WHERE i.page_id=page.id AND i.visible AND i.state<>'resolved'
          AND public.status_event_visible(i.id,NULL)
      UNION ALL
      SELECT 1 FROM public.status_maintenance m WHERE m.page_id=page.id AND m.visible
        AND m.starts_at<=now() AND now()<m.ends_at AND public.status_event_visible(NULL,m.id)
    ) events;
    RETURN jsonb_build_object('name',page.name,'slug',page.slug,'color',page.color,
      'status',overall,'last_observation_at',NULL);
  ELSIF p_section='history' THEN
    RETURN jsonb_build_object('items','[]'::jsonb,'next_cursor',NULL);
  ELSIF p_section='components' THEN
    IF p_cursor IS NOT NULL THEN
      SELECT position INTO anchor_position FROM public.status_components WHERE page_id=page.id AND id=p_cursor AND visible;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT400'; END IF;
    END IF;
    SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) ORDER BY c.position,c.id) INTO items FROM (
      SELECT id,name,position FROM public.status_components WHERE page_id=page.id AND visible
        AND (p_cursor IS NULL OR (position,id)>(anchor_position,p_cursor))
        ORDER BY position,id LIMIT p_limit+1
    ) c;
  ELSIF p_section='incidents' THEN
    IF p_cursor IS NOT NULL THEN
      SELECT started_at INTO anchor_time FROM public.status_incidents
        WHERE id=p_cursor AND page_id=page.id AND visible AND public.status_event_visible(id,NULL)
          AND (resolved_at IS NULL OR resolved_at >= now()-interval '90 days');
      IF NOT FOUND THEN RAISE SQLSTATE 'PT400'; END IF;
    END IF;
    SELECT jsonb_agg(to_jsonb(event) ORDER BY started_at DESC,id DESC) INTO items FROM (
      SELECT i.id,i.title,i.state,i.severity,i.started_at,i.resolved_at,
        ARRAY(SELECT component_id FROM public.status_incident_components WHERE incident_id=i.id ORDER BY component_id) component_ids,
        (SELECT coalesce(jsonb_agg(jsonb_build_object('message',u.message,'created_at',u.created_at) ORDER BY u.sequence),'[]')
          FROM (SELECT sequence,message,created_at FROM public.status_incident_updates
            WHERE incident_id=i.id AND visible ORDER BY sequence DESC LIMIT 100) u) updates
      FROM public.status_incidents i WHERE i.page_id=page.id AND i.visible
        AND (i.resolved_at IS NULL OR i.resolved_at >= now()-interval '90 days')
        AND (p_cursor IS NULL OR (i.started_at,i.id)<(anchor_time,p_cursor))
        AND public.status_event_visible(i.id,NULL)
      ORDER BY i.started_at DESC,i.id DESC LIMIT p_limit+1
    ) event;
  ELSIF p_section='maintenance' THEN
    IF p_cursor IS NOT NULL THEN
      SELECT starts_at INTO anchor_time FROM public.status_maintenance
        WHERE id=p_cursor AND page_id=page.id AND visible AND public.status_event_visible(NULL,id)
          AND ends_at >= now()-interval '90 days' AND starts_at <= now()+interval '90 days';
      IF NOT FOUND THEN RAISE SQLSTATE 'PT400'; END IF;
    END IF;
    SELECT jsonb_agg(to_jsonb(event) ORDER BY starts_at DESC,id DESC) INTO items FROM (
      SELECT m.id,m.title,m.starts_at,m.ends_at,
        ARRAY(SELECT component_id FROM public.status_maintenance_components WHERE maintenance_id=m.id ORDER BY component_id) component_ids
      FROM public.status_maintenance m WHERE m.page_id=page.id AND m.visible
        AND m.ends_at >= now()-interval '90 days' AND m.starts_at <= now()+interval '90 days'
        AND (p_cursor IS NULL OR (m.starts_at,m.id)<(anchor_time,p_cursor))
        AND public.status_event_visible(NULL,m.id)
      ORDER BY m.starts_at DESC,m.id DESC LIMIT p_limit+1
    ) event;
  ELSE RAISE SQLSTATE 'PT400';
  END IF;
  items := coalesce(items,'[]');
  RETURN jsonb_build_object('items',items-p_limit,
    'next_cursor',CASE WHEN jsonb_array_length(items)>p_limit THEN items->(p_limit-1)->>'id' END);
END;
$$;

REVOKE ALL ON FUNCTION public.status_event_visible(uuid,uuid),
  public.status_public_api(text,text,integer,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.status_event_visible(uuid,uuid),
  public.status_public_api(text,text,integer,uuid) TO service_role;
