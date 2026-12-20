-- Cloud organization directory. Association never grants access to project data.
CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS organizations_owner_idx ON public.organizations(owner_id);

CREATE TABLE IF NOT EXISTS public.organization_members (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','admin','member','viewer')),
  status text NOT NULL CHECK (status IN ('pending','active')),
  CHECK (role <> 'owner' OR status = 'active'),
  PRIMARY KEY (organization_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS organization_one_owner_idx
  ON public.organization_members(organization_id) WHERE role = 'owner';
CREATE INDEX IF NOT EXISTS organization_members_user_idx ON public.organization_members(user_id);

CREATE TABLE IF NOT EXISTS public.organization_projects (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS organization_projects_org_idx ON public.organization_projects(organization_id);

DO $policies$
DECLARE
  tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['organizations','organization_members','organization_projects'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', tab);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', tab);
    EXECUTE format('DROP POLICY IF EXISTS api_only ON public.%I', tab);
    EXECUTE format('CREATE POLICY api_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', tab);
  END LOOP;
END;
$policies$;

CREATE OR REPLACE FUNCTION public.list_organizations(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'name', o.name, 'role', me.role, 'status', me.status,
    'members', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.user_id, 'email', u.email, 'role', m.role, 'status', m.status
      ) ORDER BY u.email)
      FROM public.organization_members m JOIN public.users u ON u.id = m.user_id
      WHERE m.organization_id = o.id
        AND (m.user_id = p_user OR (me.status = 'active' AND me.role IN ('owner','admin')))
    ), '[]'::jsonb),
    'projects', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) ORDER BY p.name, p.id)
      FROM public.organization_projects op JOIN public.projects p ON p.id = op.project_id
      WHERE op.organization_id = o.id AND me.status = 'active'
        AND (p.owner_id = o.owner_id OR p.user_id = o.owner_id)
        AND (p.owner_id = p_user OR p.user_id = p_user OR EXISTS (
          SELECT 1 FROM public.project_members pm
          WHERE pm.project_id = p.id AND pm.user_id = p_user AND pm.status = 'active'
            AND pm.role IN ('admin','editor','analyst','viewer')
        ))
    ), '[]'::jsonb)
  ) ORDER BY o.name, o.id), '[]'::jsonb)
  FROM public.organization_members me JOIN public.organizations o ON o.id = me.organization_id
  WHERE me.user_id = p_user;
$$;

CREATE OR REPLACE FUNCTION public.manage_organization(
  p_user uuid, p_action text, p_org uuid DEFAULT NULL, p_name text DEFAULT NULL,
  p_email text DEFAULT NULL, p_role text DEFAULT NULL, p_member uuid DEFAULT NULL,
  p_project uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  org_id uuid := p_org;
  actor text;
  membership text;
  target uuid;
  target_role text;
  invalid CONSTANT jsonb := '{"error":"INVALID_INPUT"}';
  missing CONSTANT jsonb := '{"error":"NOT_FOUND"}';
  denied CONSTANT jsonb := '{"error":"FORBIDDEN"}';
  conflict CONSTANT jsonb := '{"error":"CONFLICT"}';
BEGIN
  IF p_action IN ('create','rename') AND
    (p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 100) THEN RETURN invalid; END IF;
  IF p_action = 'create' THEN
    INSERT INTO public.organizations(owner_id, name) VALUES (p_user, btrim(p_name)) RETURNING id INTO org_id;
    INSERT INTO public.organization_members(organization_id, user_id, role, status)
      VALUES (org_id, p_user, 'owner', 'active');
  ELSE
    -- Lock the organization first, then read current authorization in a new
    -- statement so queued requests see revocations committed by earlier writers.
    PERFORM 1 FROM public.organizations WHERE id = org_id FOR UPDATE;
    IF NOT FOUND THEN RETURN missing; END IF;
    SELECT role, status INTO actor, membership FROM public.organization_members
      WHERE organization_id = org_id AND user_id = p_user;
    IF NOT FOUND THEN RETURN missing; END IF;
    IF p_action = 'accept' THEN
      IF membership <> 'pending' THEN RETURN conflict; END IF;
      UPDATE public.organization_members SET status = 'active'
        WHERE organization_id = org_id AND user_id = p_user;
    ELSIF p_action = 'remove' AND p_member = p_user THEN
      IF actor = 'owner' THEN RETURN denied; END IF;
      DELETE FROM public.organization_members WHERE organization_id = org_id AND user_id = p_user;
    ELSIF membership <> 'active' OR actor NOT IN ('owner','admin') THEN
      RETURN denied;
    ELSIF p_action IN ('invite','role','remove') THEN
      IF p_action <> 'remove' THEN
        IF p_role IS NULL OR p_role NOT IN ('admin','member','viewer') THEN RETURN invalid; END IF;
        IF p_role = 'admin' AND actor <> 'owner' THEN RETURN denied; END IF;
      END IF;
      IF p_action = 'invite' THEN
        SELECT id INTO target FROM public.users WHERE email = lower(btrim(p_email)) AND is_verified;
        IF NOT FOUND THEN RETURN missing; END IF;
        INSERT INTO public.organization_members(organization_id,user_id,role,status)
          VALUES (org_id,target,p_role,'pending') ON CONFLICT DO NOTHING;
        IF NOT FOUND THEN RETURN conflict; END IF;
      ELSE
        SELECT role INTO target_role FROM public.organization_members
          WHERE organization_id = org_id AND user_id = p_member;
        IF NOT FOUND THEN RETURN missing; END IF;
        IF target_role = 'owner' OR (target_role = 'admin' AND actor <> 'owner') THEN RETURN denied; END IF;
        IF p_action = 'role' THEN
          UPDATE public.organization_members SET role = p_role
            WHERE organization_id = org_id AND user_id = p_member;
        ELSE
          DELETE FROM public.organization_members WHERE organization_id = org_id AND user_id = p_member;
        END IF;
      END IF;
    ELSIF actor <> 'owner' THEN
      RETURN denied;
    ELSIF p_action = 'rename' THEN
      UPDATE public.organizations SET name = btrim(p_name) WHERE id = org_id;
    ELSIF p_action = 'delete' THEN
      DELETE FROM public.organizations WHERE id = org_id;
    ELSIF p_action IN ('attach','detach') THEN
      PERFORM 1 FROM public.projects WHERE id = p_project
        AND (owner_id = p_user OR user_id = p_user) FOR UPDATE;
      IF NOT FOUND THEN RETURN missing; END IF;
      IF p_action = 'attach' THEN
        INSERT INTO public.organization_projects(project_id, organization_id)
          VALUES (p_project, org_id) ON CONFLICT DO NOTHING;
        IF NOT FOUND THEN RETURN conflict; END IF;
      ELSE
        DELETE FROM public.organization_projects WHERE project_id = p_project AND organization_id = org_id;
        IF NOT FOUND THEN RETURN missing; END IF;
      END IF;
    ELSE
      RETURN invalid;
    END IF;
  END IF;
  INSERT INTO public.audit_logs(user_id, action, target, metadata)
    VALUES (p_user, 'organization.' || p_action, org_id::text,
      jsonb_strip_nulls(jsonb_build_object(
        'member', CASE WHEN p_action = 'invite' THEN target WHEN p_action IN ('role','remove') THEN p_member END,
        'role', CASE WHEN p_action IN ('invite','role') THEN p_role END,
        'project', CASE WHEN p_action IN ('attach','detach') THEN p_project END
      )));
  RETURN jsonb_build_object('id', org_id);
END;
$$;
REVOKE ALL ON FUNCTION public.list_organizations(uuid),
  public.manage_organization(uuid,text,uuid,text,text,text,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_organizations(uuid),
  public.manage_organization(uuid,text,uuid,text,text,text,uuid,uuid) TO service_role;
