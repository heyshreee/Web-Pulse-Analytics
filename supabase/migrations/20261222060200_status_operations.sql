CREATE TABLE IF NOT EXISTS public.status_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  severity text NOT NULL CHECK (severity IN ('minor','major','critical')),
  state text NOT NULL DEFAULT 'investigating' CHECK (state IN ('investigating','identified','monitoring','resolved')),
  visible boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolved_at timestamptz,
  CHECK ((state='resolved') = (resolved_at IS NOT NULL) AND (resolved_at IS NULL OR resolved_at>=started_at)),
  UNIQUE(page_id,id)
);
CREATE INDEX IF NOT EXISTS status_incidents_timeline_idx ON public.status_incidents(page_id,started_at,id);
CREATE INDEX IF NOT EXISTS status_incidents_state_idx ON public.status_incidents(page_id,state);

CREATE TABLE IF NOT EXISTS public.status_incident_updates (
  incident_id uuid NOT NULL REFERENCES public.status_incidents(id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence>0),
  message text CHECK (length(btrim(message)) BETWEEN 1 AND 2000),
  internal_note text CHECK (length(btrim(internal_note)) BETWEEN 1 AND 2000),
  visible boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (message IS NOT NULL OR (NOT visible AND internal_note IS NOT NULL)),
  PRIMARY KEY(incident_id,sequence)
);

CREATE TABLE IF NOT EXISTS public.status_maintenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  visible boolean NOT NULL DEFAULT false,
  CHECK (ends_at>starts_at),
  UNIQUE(page_id,id)
);
CREATE INDEX IF NOT EXISTS status_maintenance_timeline_idx ON public.status_maintenance(page_id,starts_at,id);

-- A referenced component cannot be removed to accidentally disclose a hidden event.
CREATE TABLE IF NOT EXISTS public.status_incident_components (
  page_id uuid NOT NULL,
  incident_id uuid NOT NULL,
  component_id uuid NOT NULL,
  PRIMARY KEY(incident_id,component_id),
  FOREIGN KEY(page_id,incident_id) REFERENCES public.status_incidents(page_id,id) ON DELETE CASCADE,
  FOREIGN KEY(page_id,component_id) REFERENCES public.status_components(page_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE IF NOT EXISTS public.status_maintenance_components (
  page_id uuid NOT NULL,
  maintenance_id uuid NOT NULL,
  component_id uuid NOT NULL,
  PRIMARY KEY(maintenance_id,component_id),
  FOREIGN KEY(page_id,maintenance_id) REFERENCES public.status_maintenance(page_id,id) ON DELETE CASCADE,
  FOREIGN KEY(page_id,component_id) REFERENCES public.status_components(page_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX IF NOT EXISTS status_incident_component_idx ON public.status_incident_components(page_id,component_id);
CREATE INDEX IF NOT EXISTS status_maintenance_component_idx ON public.status_maintenance_components(page_id,component_id);

CREATE OR REPLACE FUNCTION public.status_operations_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  page uuid;
  target uuid := p_id;
  incident public.status_incidents;
  maintenance public.status_maintenance;
  entry public.status_incident_updates;
  components uuid[];
  next_state text := p_data->>'state';
  states text[] := ARRAY['investigating','identified','monitoring','resolved'];
  result jsonb;
BEGIN
  IF p_action='incident.create' THEN
    page := (p_data->>'pageId')::uuid;
  ELSIF p_action IN ('incident.list','maintenance.list','maintenance.create') THEN
    page := p_id;
  ELSIF p_action IN ('maintenance.edit','maintenance.delete') THEN
    SELECT page_id INTO page FROM public.status_maintenance WHERE id=p_id;
  ELSE
    SELECT page_id INTO page FROM public.status_incidents WHERE id=p_id;
  END IF;
  PERFORM public.status_access(p_actor,NULL,page,true);
  IF p_data ? 'componentIds' THEN
    components := ARRAY(SELECT jsonb_array_elements_text(p_data->'componentIds')::uuid);
    IF cardinality(components) NOT BETWEEN 1 AND 50 OR cardinality(components) <>
      (SELECT count(*) FROM public.status_components WHERE page_id=page AND id=ANY(components))
      THEN RAISE SQLSTATE 'PT400'; END IF;
  END IF;

  CASE p_action
    WHEN 'incident.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY started_at DESC,id DESC),'[]')
        FROM public.status_incidents i WHERE page_id=page);
    WHEN 'incident.create' THEN
      INSERT INTO public.status_incidents(page_id,title,severity,visible)
        VALUES(page,p_data->>'title',p_data->>'severity',coalesce((p_data->>'visible')::boolean,false))
        RETURNING * INTO incident;
      target := incident.id;
    WHEN 'incident.get','incident.edit','update.create' THEN
      SELECT * INTO incident FROM public.status_incidents WHERE id=p_id AND page_id=page;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
      IF p_action='incident.edit' THEN
        IF next_state IS NOT NULL AND array_position(states,next_state)
          IS DISTINCT FROM array_position(states,incident.state)+1 THEN RAISE SQLSTATE 'PT409'; END IF;
        UPDATE public.status_incidents SET
          title=coalesce(p_data->>'title',title), severity=coalesce(p_data->>'severity',severity),
          visible=coalesce((p_data->>'visible')::boolean,visible), state=coalesce(next_state,state),
          resolved_at=CASE WHEN next_state='resolved' THEN clock_timestamp() ELSE resolved_at END
          WHERE id=p_id RETURNING * INTO incident;
      ELSIF p_action='update.create' THEN
        INSERT INTO public.status_incident_updates(incident_id,sequence,message,internal_note,visible)
          SELECT p_id,coalesce(max(sequence),0)+1,p_data->>'message',p_data->>'internalNote',
            coalesce((p_data->>'visible')::boolean,false)
          FROM public.status_incident_updates WHERE incident_id=p_id RETURNING * INTO entry;
        result := to_jsonb(entry);
      END IF;
    WHEN 'maintenance.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(m) || jsonb_build_object('component_ids',
        ARRAY(SELECT component_id FROM public.status_maintenance_components WHERE maintenance_id=m.id ORDER BY component_id))
        ORDER BY starts_at DESC,id DESC),'[]') FROM public.status_maintenance m WHERE page_id=page);
    WHEN 'maintenance.create' THEN
      INSERT INTO public.status_maintenance(page_id,title,starts_at,ends_at,visible)
        VALUES(page,p_data->>'title',(p_data->>'startsAt')::timestamptz,(p_data->>'endsAt')::timestamptz,
          coalesce((p_data->>'visible')::boolean,false)) RETURNING * INTO maintenance;
      target := maintenance.id;
    WHEN 'maintenance.edit' THEN
      UPDATE public.status_maintenance SET title=coalesce(p_data->>'title',title),
        starts_at=coalesce((p_data->>'startsAt')::timestamptz,starts_at),
        ends_at=coalesce((p_data->>'endsAt')::timestamptz,ends_at),
        visible=coalesce((p_data->>'visible')::boolean,visible)
        WHERE id=p_id AND page_id=page RETURNING * INTO maintenance;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
    WHEN 'maintenance.delete' THEN
      DELETE FROM public.status_maintenance WHERE id=p_id AND page_id=page;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
      result := jsonb_build_object('id',target);
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
  IF p_action IN ('incident.create','maintenance.create') AND components IS NULL THEN RAISE SQLSTATE 'PT400'; END IF;
  IF result IS NULL AND incident.id IS NOT NULL THEN
    IF components IS NOT NULL THEN
      DELETE FROM public.status_incident_components WHERE incident_id=target;
      INSERT INTO public.status_incident_components SELECT page,target,unnest(components);
    END IF;
    result := to_jsonb(incident) || jsonb_build_object('component_ids',
      ARRAY(SELECT component_id FROM public.status_incident_components WHERE incident_id=target ORDER BY component_id),
      'updates',(SELECT coalesce(jsonb_agg(to_jsonb(u) ORDER BY sequence),'[]')
        FROM public.status_incident_updates u WHERE incident_id=target));
  ELSIF result IS NULL THEN
    IF components IS NOT NULL THEN
      DELETE FROM public.status_maintenance_components WHERE maintenance_id=target;
      INSERT INTO public.status_maintenance_components SELECT page,target,unnest(components);
    END IF;
    result := to_jsonb(maintenance) || jsonb_build_object('component_ids',
      ARRAY(SELECT component_id FROM public.status_maintenance_components WHERE maintenance_id=target ORDER BY component_id));
  END IF;
  IF p_action<>'incident.get' THEN PERFORM public.status_record(p_actor,page,p_action,target); END IF;
  RETURN result;
END;
$$;

DO $policies$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['status_incidents','status_incident_updates','status_maintenance','status_incident_components','status_maintenance_components'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',tab);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role',tab);
    EXECUTE format('DROP POLICY IF EXISTS api_only ON public.%I',tab);
    EXECUTE format('CREATE POLICY api_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',tab);
  END LOOP;
END;
$policies$;

REVOKE ALL ON FUNCTION public.status_operations_api(uuid,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.status_operations_api(uuid,text,uuid,jsonb) TO service_role;
