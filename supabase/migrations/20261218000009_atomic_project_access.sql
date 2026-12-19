-- Project locks serialize invitations. Lock the owner policy inputs before
-- using the limits resolved by the server's shared entitlement catalog.
CREATE OR REPLACE FUNCTION public.transition_project_invitation(
  p_project uuid, p_actor uuid, p_action text, p_hash text,
  p_invitation uuid, p_email text, p_role text, p_policy jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  owner_id_ uuid;
  actor_email text;
  owner_snapshot jsonb;
  inv public.project_invitations%ROWTYPE;
  member public.project_members%ROWTYPE;
  used_seats integer;
  seat_limit integer;
  next_status text;
  recipient uuid;
BEGIN
  SELECT coalesce(p.owner_id,p.user_id) INTO owner_id_ FROM public.projects p
    WHERE p.id=p_project FOR UPDATE;
  IF owner_id_ IS NULL THEN RETURN '{"error":"missing"}'; END IF;
  SELECT lower(trim(email)) INTO actor_email FROM public.users WHERE id=p_actor FOR SHARE;
  IF actor_email IS NULL OR (p_action IN ('create','revoke') AND p_actor <> owner_id_) THEN
    RETURN '{"error":"forbidden"}';
  END IF;

  IF p_action IN ('accept','reject','revoke') THEN
    SELECT i.* INTO inv FROM public.project_invitations i WHERE i.project_id=p_project
      AND CASE WHEN p_action='revoke' THEN i.id=p_invitation ELSE i.token_hash=p_hash END FOR UPDATE;
    IF NOT FOUND THEN RETURN '{"error":"missing"}'; END IF;
    IF p_action <> 'revoke' AND lower(trim(inv.invited_email)) <> actor_email THEN
      RETURN '{"error":"forbidden"}';
    END IF;
    IF inv.status <> 'pending' THEN RETURN '{"error":"inactive"}'; END IF;
    p_role := inv.role;
  ELSIF p_action IS DISTINCT FROM 'create' THEN
    RETURN '{"error":"forbidden"}';
  END IF;

  IF p_action IN ('create','accept') THEN
    SELECT jsonb_build_object('plan',to_jsonb(u)->'plan','custom_limits',to_jsonb(u)->'custom_limits')
      INTO owner_snapshot FROM public.users u WHERE u.id=owner_id_ FOR SHARE;
    IF NOT FOUND OR owner_snapshot IS DISTINCT FROM p_policy->'snapshot' THEN
      RETURN '{"error":"stale"}';
    END IF;
    seat_limit := (p_policy->>'limit')::integer;
    IF (p_policy->>'enabled')::boolean IS NOT TRUE OR
       (owner_snapshot->>'plan' IS NOT NULL AND seat_limit IS NULL) THEN
      RETURN '{"error":"limit"}';
    END IF;
    IF p_role NOT IN ('admin','analyst','viewer') OR
       (p_role='analyst' AND (p_policy->>'analyst')::boolean IS NOT TRUE) THEN
      RETURN '{"error":"forbidden"}';
    END IF;
    SELECT 1 + count(*) INTO used_seats FROM public.project_members
      WHERE project_id=p_project AND user_id<>owner_id_ AND status='active';
  END IF;

  IF p_action='create' THEN
    p_email := lower(trim(p_email));
    IF p_email IS NULL OR p_email=actor_email OR position('@' IN p_email)=0 THEN
      RETURN '{"error":"forbidden"}';
    END IF;
    UPDATE public.project_invitations SET status='expired'
      WHERE project_id=p_project AND status='pending' AND expires_at<=clock_timestamp();
    SELECT id INTO recipient FROM public.users WHERE lower(email)=p_email;
    IF EXISTS (SELECT FROM public.project_invitations WHERE project_id=p_project
               AND status='pending' AND lower(invited_email)=p_email)
       OR EXISTS (SELECT FROM public.project_members WHERE project_id=p_project AND user_id=recipient) THEN
      RETURN '{"error":"duplicate"}';
    END IF;
    IF seat_limit IS NOT NULL AND used_seats + (SELECT count(*) FROM public.project_invitations
       WHERE project_id=p_project AND status='pending') >= seat_limit THEN
      RETURN '{"error":"limit"}';
    END IF;
    INSERT INTO public.project_invitations(project_id,invited_by,invited_email,role,token_hash)
      VALUES(p_project,p_actor,p_email,p_role,p_hash) RETURNING * INTO STRICT inv;
    RETURN jsonb_build_object('recipient',recipient,'invitation',jsonb_build_object(
      'id',inv.id,'project_id',p_project,'invited_email',p_email,'role',inv.role,
      'status',inv.status,'expires_at',inv.expires_at,'created_at',inv.created_at));
  END IF;

  IF inv.expires_at<=clock_timestamp() THEN
    UPDATE public.project_invitations SET status='expired' WHERE id=inv.id AND status='pending';
    RETURN '{"error":"expired"}';
  END IF;
  IF p_action='accept' THEN
    IF p_actor=owner_id_ OR EXISTS (SELECT FROM public.project_members WHERE project_id=p_project AND user_id=p_actor)
      THEN RETURN '{"error":"duplicate"}'; END IF;
    IF used_seats>=seat_limit THEN RETURN '{"error":"limit"}'; END IF;
    INSERT INTO public.project_members(project_id,user_id,role,status)
      VALUES(p_project,p_actor,inv.role,'active') RETURNING * INTO STRICT member;
  END IF;
  next_status := CASE p_action WHEN 'accept' THEN 'accepted' WHEN 'reject' THEN 'rejected' ELSE 'revoked' END;
  UPDATE public.project_invitations SET status=next_status,responded_at=clock_timestamp()
    WHERE id=inv.id AND status='pending' RETURNING * INTO STRICT inv;
  IF inv.status IS DISTINCT FROM next_status THEN RAISE EXCEPTION 'Invitation transition failed'; END IF;
  RETURN jsonb_build_object('status',inv.status,'member',CASE WHEN p_action='accept' THEN
    jsonb_build_object('id',member.id,'project_id',member.project_id,'user_id',member.user_id,
      'role',member.role,'status',member.status,'created_at',member.created_at) END);
END;
$$;

CREATE OR REPLACE FUNCTION public.rotate_project_api_key(
  p_project uuid, p_actor uuid, p_key uuid, p_prefix text, p_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  previous_name text;
  replacement public.api_keys%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.projects WHERE id=p_project AND (user_id=p_actor OR owner_id=p_actor) FOR SHARE;
  IF NOT FOUND THEN
    PERFORM 1 FROM public.project_members WHERE project_id=p_project AND user_id=p_actor
      AND status='active' AND role IN ('admin','editor') FOR SHARE;
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  UPDATE public.api_keys SET revoked_at=clock_timestamp()
    WHERE project_id=p_project AND id=p_key AND revoked_at IS NULL
    RETURNING name INTO previous_name;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.api_keys(project_id,name,key_prefix,key_hash)
    VALUES(p_project,coalesce(nullif(previous_name,''),'API Key') || ' (rotated)',p_prefix,p_hash)
    RETURNING * INTO STRICT replacement;
  RETURN jsonb_build_object('id',replacement.id,'project_id',replacement.project_id,
    'name',replacement.name,'key_prefix',replacement.key_prefix,'expires_at',replacement.expires_at,
    'revoked_at',replacement.revoked_at,'created_at',replacement.created_at);
END;
$$;

REVOKE ALL ON FUNCTION public.transition_project_invitation(uuid,uuid,text,text,uuid,text,text,jsonb),
  public.rotate_project_api_key(uuid,uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_project_invitation(uuid,uuid,text,text,uuid,text,text,jsonb),
  public.rotate_project_api_key(uuid,uuid,uuid,text,text) TO service_role;
