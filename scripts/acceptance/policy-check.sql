-- Check whether a non-null identity can read other project records under
-- simulated direct SELECT grants. These grants roll back before the API starts.
BEGIN;
SET LOCAL statement_timeout = '3s';
INSERT INTO public.users (id, email) VALUES
 ('11111111-1111-4111-8111-111111111111', 'identity@example.test'),
 ('22222222-2222-4222-8222-222222222222', 'other@example.test');
INSERT INTO public.projects (id, name, user_id, owner_id, tracking_id)
 VALUES ('33333333-3333-4333-8333-333333333333','Restricted',
 '22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','trk_restricted');
GRANT SELECT ON public.projects, public.project_members, public.api_keys TO authenticated;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
DO $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Missing identity'; END IF;
 IF EXISTS (SELECT id FROM public.projects) THEN RAISE EXCEPTION 'Unexpected project access'; END IF;
 RAISE NOTICE 'Policy check passed with synthetic identity';
END $$;
ROLLBACK;
