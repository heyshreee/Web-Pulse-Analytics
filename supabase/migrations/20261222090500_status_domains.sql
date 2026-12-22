CREATE TABLE IF NOT EXISTS public.status_domains(
  page_id uuid PRIMARY KEY REFERENCES public.status_pages(id) ON DELETE CASCADE,
  hostname text NOT NULL CHECK(hostname ~ '^[a-z0-9.-]{4,230}$'),
  challenge uuid NOT NULL DEFAULT gen_random_uuid(),
  challenge_until timestamptz NOT NULL DEFAULT now()+interval '24 hours',
  verified_until timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS status_domain_active ON public.status_domains(hostname) WHERE verified_until IS NOT NULL;
ALTER TABLE public.status_domains ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.status_domains FROM PUBLIC,anon,authenticated,wp_status_worker,wp_status_dispatch,service_role;
CREATE POLICY status_domain_service ON public.status_domains TO service_role USING(true) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.status_domains TO service_role;

CREATE OR REPLACE FUNCTION public.status_domain_api(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE binding public.status_domains;
BEGIN
  PERFORM public.status_access(p_actor,NULL,p_id,true);
  CASE p_action
    WHEN 'domain.get' THEN
      RETURN coalesce((SELECT to_jsonb(d) FROM public.status_domains d WHERE page_id=p_id),'{}');
    WHEN 'domain.request' THEN
      INSERT INTO public.status_domains AS d(page_id,hostname) VALUES(p_id,p_data->>'hostname')
        ON CONFLICT(page_id) DO UPDATE SET hostname=excluded.hostname,challenge=excluded.challenge,
          challenge_until=excluded.challenge_until,
          verified_until=CASE WHEN d.hostname=excluded.hostname THEN d.verified_until END;
    WHEN 'domain.verify' THEN
      SELECT * INTO binding FROM public.status_domains WHERE page_id=p_id AND challenge=(p_data->>'challenge')::uuid
        AND hostname=p_data->>'hostname' AND challenge_until>now() FOR UPDATE;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT409'; END IF;
      PERFORM pg_advisory_xact_lock(62819,hashtext(binding.hostname));
      UPDATE public.status_domains SET verified_until=NULL,challenge_until=now()
        WHERE hostname=binding.hostname AND page_id<>p_id AND verified_until<=now();
      UPDATE public.status_domains SET verified_until=now()+interval '24 hours',challenge_until=now() WHERE page_id=p_id;
    WHEN 'domain.detach' THEN
      DELETE FROM public.status_domains WHERE page_id=p_id;
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
  PERFORM public.status_record(p_actor,p_id,p_action,p_id);
  RETURN coalesce((SELECT to_jsonb(d) FROM public.status_domains d WHERE page_id=p_id),'{}');
END;
$$;
CREATE OR REPLACE FUNCTION public.status_domain_site(p_host text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE slug text;
BEGIN
  SELECT p.slug INTO slug FROM public.status_domains d JOIN public.status_pages p ON p.id=d.page_id
    WHERE d.hostname=p_host AND d.verified_until>now() AND p.published AND p.archived_at IS NULL;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
  RETURN public.status_site(slug,p_data);
END;
$$;
REVOKE ALL ON FUNCTION public.status_domain_api(uuid,text,uuid,jsonb),public.status_domain_site(text,jsonb)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_domain_api(uuid,text,uuid,jsonb),public.status_domain_site(text,jsonb)
  TO service_role;
