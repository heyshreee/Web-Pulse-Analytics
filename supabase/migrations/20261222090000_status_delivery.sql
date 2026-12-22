-- Cloud only. The dispatcher can execute narrowly scoped functions, never scan addresses.
DO $role$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='wp_status_dispatch') THEN
    CREATE ROLE wp_status_dispatch NOLOGIN NOINHERIT;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='wp_status_dispatch' AND
    (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolcanlogin OR rolreplication))
    OR EXISTS (SELECT FROM pg_auth_members WHERE member='wp_status_dispatch'::regrole)
    THEN RAISE EXCEPTION 'Unsafe delivery role'; END IF;
END;
$role$;
GRANT USAGE ON SCHEMA wp_status TO wp_status_dispatch;

ALTER TABLE public.status_pages ADD COLUMN IF NOT EXISTS subscriptions boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.status_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.status_pages(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK(channel IN ('email','webhook')),
  address_key text NOT NULL CHECK(address_key ~ '^[a-f0-9]{64}$'),
  masked text NOT NULL CHECK(length(masked) BETWEEN 1 AND 255),
  envelope text NOT NULL CHECK(length(envelope) BETWEEN 50 AND 8192),
  generation uuid NOT NULL DEFAULT gen_random_uuid(),
  verify_digest text UNIQUE CHECK(verify_digest ~ '^[a-f0-9]{64}$'),
  unsubscribe_digest text UNIQUE CHECK(unsubscribe_digest ~ '^[a-f0-9]{64}$'),
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz,
  verified_at timestamptz,
  revoked_at timestamptz,
  maintenance boolean NOT NULL DEFAULT true,
  updates boolean NOT NULL DEFAULT true,
  UNIQUE(page_id,channel,address_key),
  UNIQUE(page_id,id,channel)
);
CREATE TABLE IF NOT EXISTS public.status_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL,
  subscriber_id uuid NOT NULL,
  generation uuid NOT NULL,
  channel text NOT NULL,
  event_key text NOT NULL CHECK(length(event_key) BETWEEN 1 AND 180),
  kind text NOT NULL CHECK(kind IN ('confirmation','opened','update','recovery','maintenance','postmortem')),
  source_id uuid NOT NULL,
  sequence integer,
  revision text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','retry','delivered','failed','review','cancelled')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 4),
  next_attempt timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  outcome text CHECK(outcome IN ('accepted','temporary','rejected','uncertain','withdrawn','expired')),
  UNIQUE(page_id,event_key,subscriber_id,channel),
  FOREIGN KEY(page_id,subscriber_id,channel) REFERENCES public.status_subscribers(page_id,id,channel) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS status_delivery_due ON public.status_notifications(next_attempt,created_at)
  WHERE state IN ('pending','retry');
CREATE INDEX IF NOT EXISTS status_delivery_inflight ON public.status_notifications(lease_until) WHERE state='sending';
CREATE INDEX IF NOT EXISTS status_delivery_recipient ON public.status_notifications(subscriber_id,state);
CREATE INDEX IF NOT EXISTS status_delivery_admin ON public.status_notifications(page_id,created_at DESC);

DO $permissions$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['status_subscribers','status_notifications'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role, wp_status_worker, wp_status_dispatch',tab);
    IF NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename=tab AND policyname='owner_only') THEN
      EXECUTE format('CREATE POLICY owner_only ON public.%I FOR ALL TO CURRENT_USER USING (true) WITH CHECK (true)',tab);
    END IF;
  END LOOP;
END;
$permissions$;
