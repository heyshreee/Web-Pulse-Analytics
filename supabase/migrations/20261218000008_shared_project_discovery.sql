-- Resolve the list in one snapshot. A matching membership cannot confer ownership.
CREATE INDEX IF NOT EXISTS project_members_active_user_project
  ON public.project_members(user_id, project_id) WHERE status = 'active';

CREATE FUNCTION public.list_accessible_projects(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH accessible AS (
    SELECT p.id, p.name, p.user_id, p.owner_id, p.slug, p.domain, p.environment, p.tracking_id,
           p.allowed_origins, p.target_url, p.description, p.timezone, p.tracking_enabled,
           p.is_active, p.archived_at, p.created_at, p.updated_at, p.is_pinned,
           coalesce(p.user_id = p_user OR p.owner_id = p_user, false) AS owned, m.role
    FROM public.projects p
    LEFT JOIN public.project_members m ON m.project_id = p.id AND m.user_id = p_user
      AND m.status = 'active' AND m.role IN ('viewer','analyst','editor','admin')
    WHERE p.user_id = p_user OR p.owner_id = p_user OR m.project_id IS NOT NULL
  )
  SELECT coalesce(jsonb_agg(
    (to_jsonb(a) - 'owned' - 'role' - 'user_id' - 'owner_id') ||
    jsonb_build_object('isOwner', a.owned, 'memberRole', CASE WHEN a.owned THEN 'owner' ELSE a.role END,
                       'is_pinned', a.owned AND a.is_pinned) ||
    CASE WHEN a.owned THEN jsonb_build_object('user_id',a.user_id,'owner_id',a.owner_id) ELSE '{}'::jsonb END
    ORDER BY a.created_at DESC, a.id
  ), '[]'::jsonb) FROM accessible a;
$$;

REVOKE ALL ON FUNCTION public.list_accessible_projects(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_accessible_projects(uuid) TO service_role;
