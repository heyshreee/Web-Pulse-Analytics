-- Only new DNS proofs are subject to suspension. Existing proofs stay usable.
ALTER TABLE public.project_origins
  ADD COLUMN IF NOT EXISTS dns_missing_since timestamptz,
  ADD COLUMN IF NOT EXISTS dns_next_check_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS dns_enforced boolean NOT NULL DEFAULT false;
ALTER TABLE public.project_origins ALTER COLUMN dns_enforced SET DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_dns_due ON public.project_origins(dns_next_check_at, id)
  WHERE status = 'verified' AND verification_method = 'dns_txt';

-- Apply a single observation and its inbox notification atomically. Ignore stale workers.
CREATE OR REPLACE FUNCTION public.record_dns_check(p_id uuid, p_updated_at timestamptz, p_result text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  rec public.project_origins%ROWTYPE;
  missing timestamptz;
  suspend boolean := false;
  headline text;
  detail text;
  checked timestamptz := now();
BEGIN
  IF p_result IS NULL OR p_result NOT IN ('match','missing','retry') THEN
    RAISE EXCEPTION 'Invalid DNS outcome';
  END IF;
  SELECT * INTO rec FROM public.project_origins
    WHERE id = p_id AND updated_at = p_updated_at AND status = 'verified'
      AND verification_method = 'dns_txt' AND dns_next_check_at <= checked FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  missing := rec.dns_missing_since;
  IF p_result = 'match' AND missing IS NOT NULL THEN
    missing := NULL;
    headline := 'Website verification restored';
    detail := 'The DNS record matches again. Tracking is active.';
  ELSIF p_result = 'missing' THEN
    IF missing IS NULL THEN
      missing := checked;
      headline := 'Check your website DNS record';
      detail := CASE WHEN rec.dns_enforced THEN
        'Restore the TXT record within 7 days to keep tracking active.'
        ELSE 'Tracking remains active for this existing website. Please restore its TXT record.' END;
    ELSIF rec.dns_enforced AND missing <= checked - interval '168 hours' THEN
      suspend := true;
      headline := 'Website tracking paused';
      detail := 'Restore the TXT record and click Verify to resume tracking.';
    END IF;
  END IF;

  UPDATE public.project_origins SET
    dns_missing_since = CASE WHEN suspend THEN NULL ELSE missing END,
    dns_next_check_at = checked + CASE WHEN p_result = 'retry' THEN interval '1 hour' ELSE interval '24 hours' END,
    last_checked_at = checked,
    status = CASE WHEN suspend THEN 'pending' ELSE status END,
    verified_at = CASE WHEN suspend THEN NULL ELSE verified_at END
    WHERE id = rec.id;

  IF suspend THEN
    PERFORM 1 FROM public.projects WHERE id = rec.project_id FOR UPDATE;
    UPDATE public.projects SET allowed_origins = (
      SELECT string_agg(origin, ',' ORDER BY created_at) FROM public.project_origins
      WHERE project_id = rec.project_id AND status = 'verified'
    ) WHERE id = rec.project_id;
  END IF;
  IF headline IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type)
    SELECT coalesce(owner_id,user_id), headline,
      rec.origin || ' — ' || detail || ' Open Integration Snippets in ' || name || '.',
      'security'
    FROM public.projects WHERE id = rec.project_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.record_dns_check(uuid,timestamptz,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_dns_check(uuid,timestamptz,text) TO service_role;
