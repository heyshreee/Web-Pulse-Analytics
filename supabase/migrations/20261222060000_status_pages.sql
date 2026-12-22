-- Cloud only. Parent ownership is immutable. Archived slugs remain reserved.
CREATE TABLE IF NOT EXISTS public.status_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
    AND slug NOT IN ('webpulse','platform','api','status','admin','www','app','beta','cdn','docs','p')),
  color text CHECK (color ~ '^#[a-fA-F0-9]{6}$'),
  published boolean NOT NULL DEFAULT false,
  revision bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CHECK (archived_at IS NULL OR NOT published)
);
CREATE INDEX IF NOT EXISTS status_pages_org_idx ON public.status_pages(organization_id, created_at, id)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS public.status_components (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  position integer NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 10000),
  visible boolean NOT NULL DEFAULT false,
  UNIQUE (page_id, id)
);
CREATE INDEX IF NOT EXISTS status_components_order_idx ON public.status_components(page_id,position,id);

-- Use the same lock as manage_organization, then re-read membership in a new
-- statement. Resolve child requests from their stored parent, never a body ID.
CREATE OR REPLACE FUNCTION public.status_access(p_actor uuid, p_org uuid, p_page uuid, p_manager boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  org uuid := p_org;
  owner_user uuid;
  actor_role text;
  policy jsonb;
BEGIN
  IF p_page IS NOT NULL THEN
    SELECT organization_id INTO org FROM public.status_pages WHERE id=p_page;
  END IF;
  SELECT owner_id INTO owner_user FROM public.organizations WHERE id=org FOR UPDATE;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
  SELECT role INTO actor_role FROM public.organization_members
    WHERE organization_id=org AND user_id=p_actor AND status='active';
  IF NOT FOUND OR (actor_role='owner' AND owner_user<>p_actor) THEN RAISE SQLSTATE 'PT404'; END IF;
  IF p_page IS NOT NULL THEN
    PERFORM 1 FROM public.status_pages WHERE id=p_page AND organization_id=org AND archived_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
  END IF;
  IF p_manager AND actor_role NOT IN ('owner','admin') THEN RAISE SQLSTATE 'PT403'; END IF;
  SELECT custom_limits INTO policy FROM public.users WHERE id=owner_user;
  IF policy #> '{features,status_pages}' IS DISTINCT FROM 'true'::jsonb THEN RAISE SQLSTATE 'PT403'; END IF;
  RETURN policy->'status';
END;
$$;

-- Audit only server-derived IDs and fixed action names. No request metadata.
CREATE OR REPLACE FUNCTION public.status_record(p_actor uuid,p_page uuid,p_action text,p_target uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.status_pages SET revision=revision+1 WHERE id=p_page;
  INSERT INTO public.audit_logs(user_id,action,target,metadata)
    VALUES (p_actor,'status.'||p_action,p_target::text,jsonb_build_object('page_id',p_page));
END;
$$;

CREATE OR REPLACE FUNCTION public.status_pages_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  org uuid;
  page uuid;
  policy jsonb;
  result jsonb;
  target uuid;
BEGIN
  IF p_action IN ('page.list','page.create') THEN
    org := (p_data->>'organizationId')::uuid;
  ELSIF p_action IN ('component.get','component.edit','component.delete') THEN
    SELECT page_id INTO page FROM public.status_components WHERE id=p_id;
  ELSE
    page := p_id;
  END IF;
  policy := public.status_access(p_actor,org,page,p_action NOT IN ('page.list','page.get','component.list','component.get'));
  CASE p_action
    WHEN 'page.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY created_at,id),'[]')
        FROM public.status_pages p WHERE organization_id=org AND archived_at IS NULL);
    WHEN 'page.get' THEN
      RETURN (SELECT to_jsonb(p) FROM public.status_pages p WHERE id=page);
    WHEN 'page.create' THEN
      IF jsonb_typeof(policy->'pages') IS DISTINCT FROM 'number'
        OR (SELECT count(*) FROM public.status_pages WHERE organization_id=org AND archived_at IS NULL)
          >= (policy->>'pages')::integer THEN RAISE SQLSTATE 'PT409'; END IF;
      INSERT INTO public.status_pages(organization_id,name,slug,color)
        VALUES(org,p_data->>'name',p_data->>'slug',p_data->>'color') RETURNING id INTO page;
    WHEN 'page.edit' THEN
      UPDATE public.status_pages SET name=coalesce(p_data->>'name',name),
        slug=coalesce(p_data->>'slug',slug),color=coalesce(p_data->>'color',color) WHERE id=page;
    WHEN 'page.publish','page.unpublish','page.archive' THEN
      UPDATE public.status_pages SET published=p_action='page.publish',
        archived_at=CASE WHEN p_action='page.archive' THEN now() END WHERE id=page;
    WHEN 'component.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY position,id),'[]')
        FROM public.status_components c WHERE page_id=page);
    WHEN 'component.get' THEN
      SELECT to_jsonb(c) INTO result FROM public.status_components c WHERE id=p_id AND page_id=page;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
      RETURN result;
    WHEN 'component.create' THEN
      INSERT INTO public.status_components AS c(page_id,name,position,visible)
        VALUES(page,p_data->>'name',coalesce((p_data->>'position')::integer,0),
          coalesce((p_data->>'visible')::boolean,false)) RETURNING id,to_jsonb(c) INTO target,result;
    WHEN 'component.edit' THEN
      UPDATE public.status_components AS c SET name=coalesce(p_data->>'name',name),
        position=coalesce((p_data->>'position')::integer,position),visible=coalesce((p_data->>'visible')::boolean,visible)
        WHERE id=p_id AND page_id=page RETURNING id,to_jsonb(c) INTO target,result;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
    WHEN 'component.delete' THEN
      DELETE FROM public.status_components WHERE id=p_id AND page_id=page RETURNING id INTO target;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
      result := jsonb_build_object('id',target);
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
  PERFORM public.status_record(p_actor,page,p_action,coalesce(target,page));
  RETURN coalesce(result,(SELECT to_jsonb(p) FROM public.status_pages p WHERE id=page));
END;
$$;

DO $policies$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['status_pages','status_components'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',tab);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role',tab);
    EXECUTE format('DROP POLICY IF EXISTS api_only ON public.%I',tab);
    EXECUTE format('CREATE POLICY api_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',tab);
  END LOOP;
END;
$policies$;

REVOKE ALL ON FUNCTION public.status_access(uuid,uuid,uuid,boolean),
  public.status_record(uuid,uuid,text,uuid),
  public.status_pages_api(uuid,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.status_access(uuid,uuid,uuid,boolean),
  public.status_record(uuid,uuid,text,uuid),
  public.status_pages_api(uuid,text,uuid,jsonb) TO service_role;
