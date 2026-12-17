-- Hosted Supabase can grant EXECUTE directly to these roles on creation.
-- Only the server may invoke the privileged tracking ID mutations.
REVOKE EXECUTE ON FUNCTION public.regenerate_project_tracking_id(uuid, text, uuid, integer)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.revoke_project_tracking_id(uuid, text, uuid)
  FROM PUBLIC, anon, authenticated;
