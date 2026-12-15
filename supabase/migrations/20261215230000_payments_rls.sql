-- Payment reads and writes go through the authenticated server.
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payments FROM PUBLIC, anon, authenticated;
CREATE POLICY payments_service_role_only ON public.payments
  FOR ALL TO service_role USING (true) WITH CHECK (true);
