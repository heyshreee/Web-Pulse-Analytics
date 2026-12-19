-- Test-only faults in the transient PostgreSQL container. Sequence increments
-- survive a rolled-back request so the next attempt can succeed.
CREATE SEQUENCE public.test_key_attempt;
CREATE SEQUENCE public.test_remove_attempt;
CREATE FUNCTION public.test_mutation_failure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF nextval('public.test_remove_attempt') = 1 THEN RAISE EXCEPTION 'fixture removal failure'; END IF;
    RETURN OLD;
  END IF;
  IF nextval('public.test_key_attempt') <= 2 THEN RAISE EXCEPTION 'fixture key failure'; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER test_key_failure BEFORE UPDATE OF revoked_at ON public.api_keys
  FOR EACH ROW EXECUTE FUNCTION public.test_mutation_failure();
CREATE TRIGGER test_member_failure BEFORE DELETE ON public.project_members
  FOR EACH ROW EXECUTE FUNCTION public.test_mutation_failure();

-- Fail after the first write in each transaction, including a skipped UPDATE.
CREATE SEQUENCE public.test_accept_attempt;
CREATE SEQUENCE public.test_replace_attempt;
CREATE FUNCTION public.test_final_write() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='api_keys' THEN
    IF nextval('public.test_replace_attempt')=1 THEN
      RAISE EXCEPTION 'fixture replacement failure';
    END IF;
  ELSIF nextval('public.test_accept_attempt')=1 THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER test_accept_failure BEFORE UPDATE ON public.project_invitations
  FOR EACH ROW WHEN (NEW.status='accepted') EXECUTE FUNCTION public.test_final_write();
CREATE TRIGGER test_replace_failure BEFORE INSERT ON public.api_keys
  FOR EACH ROW WHEN (NEW.name LIKE '% (rotated)') EXECUTE FUNCTION public.test_final_write();
