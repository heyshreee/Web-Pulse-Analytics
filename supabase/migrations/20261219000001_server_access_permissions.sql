-- Browser clients use the API. Do not rely on a database's default ACLs
-- or legacy member policies to protect server-managed identity and access data.
REVOKE ALL ON TABLE public.users, public.user_sessions, public.projects,
  public.project_members, public.project_invitations, public.api_keys
  FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users, public.user_sessions,
  public.projects, public.project_members, public.project_invitations, public.api_keys
  TO service_role;
