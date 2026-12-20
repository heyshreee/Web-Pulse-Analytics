-- A password change and the invalidation of existing credentials must commit together.
-- Service-role callers retain the existing API contract. No client grants are added.
CREATE OR REPLACE FUNCTION public.revoke_sessions_on_password_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.user_sessions
     SET revoked_at = pg_catalog.statement_timestamp()
   WHERE user_id = NEW.id
     AND purpose IN ('session', 'password_reset')
     AND revoked_at IS NULL;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_sessions_on_password_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS revoke_sessions_on_password_change ON public.users;
CREATE TRIGGER revoke_sessions_on_password_change
AFTER UPDATE OF password_hash ON public.users
FOR EACH ROW WHEN (OLD.password_hash IS DISTINCT FROM NEW.password_hash)
EXECUTE FUNCTION public.revoke_sessions_on_password_change();
