-- Consent changes cancel unsent work in the same transaction.
ALTER TABLE public.status_subscribers ADD COLUMN IF NOT EXISTS consent_slug text;
CREATE OR REPLACE FUNCTION wp_status.withdraw() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.status_notifications SET state='cancelled',outcome='withdrawn'
    WHERE subscriber_id=NEW.id AND state IN ('pending','retry')
      AND (NEW.revoked_at IS NOT NULL OR generation<>NEW.generation OR kind='confirmation');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION wp_status.withdraw() FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE TRIGGER status_withdraw AFTER UPDATE OF generation,revoked_at,verified_at
  ON public.status_subscribers FOR EACH ROW EXECUTE FUNCTION wp_status.withdraw();

CREATE OR REPLACE FUNCTION public.status_consent(p_slug text,p_action text,p_data jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  page uuid;
  recipient public.status_subscribers;
  stamp timestamptz:=clock_timestamp();
  fingerprint text;
BEGIN
  -- Possession permits revocation even after publication, ownership policy or slug changes.
  IF p_action='unsubscribe' THEN
    UPDATE public.status_subscribers SET revoked_at=stamp,verify_digest=NULL,unsubscribe_digest=NULL
      WHERE unsubscribe_digest=p_data->>'digest' AND consent_slug=p_slug AND revoked_at IS NULL AND channel='email';
    RETURN true;
  END IF;
  SELECT p.id INTO page FROM public.status_pages p JOIN public.organizations o ON o.id=p.organization_id
    JOIN public.users u ON u.id=o.owner_id WHERE p.slug=p_slug AND p.published AND p.archived_at IS NULL
    AND p.subscriptions AND u.custom_limits #> '{features,status_pages}'='true'::jsonb FOR UPDATE OF p;
  IF NOT FOUND THEN RETURN true; END IF;
  IF p_action='verify' THEN
    UPDATE public.status_subscribers SET verified_at=stamp,verify_digest=NULL,expires_at=NULL
      WHERE page_id=page AND channel='email' AND verified_at IS NULL AND revoked_at IS NULL
        AND verify_digest=p_data->>'digest' AND expires_at>stamp;
    RETURN true;
  END IF;
  IF p_action<>'subscribe' THEN RAISE SQLSTATE 'PT400'; END IF;
  fingerprint:=encode(sha256(convert_to(page::text||':'||(p_data->>'addressKey'),'UTF8')),'hex');
  INSERT INTO public.status_subscribers AS s(page_id,consent_slug,channel,address_key,masked,envelope,generation,
    verify_digest,unsubscribe_digest,requested_at,expires_at,maintenance,updates)
    VALUES(page,p_slug,'email',fingerprint,p_data->>'masked',p_data->>'envelope',(p_data->>'generation')::uuid,
      p_data->>'verify',p_data->>'unsubscribe',stamp,stamp+interval '30 minutes',
      (p_data->>'maintenance')::boolean,(p_data->>'updates')::boolean)
    ON CONFLICT(page_id,channel,address_key) DO UPDATE SET
      generation=excluded.generation,consent_slug=p_slug,envelope=excluded.envelope,verify_digest=excluded.verify_digest,
      unsubscribe_digest=excluded.unsubscribe_digest,requested_at=stamp,expires_at=excluded.expires_at,
      maintenance=excluded.maintenance,updates=excluded.updates,verified_at=NULL,revoked_at=NULL
    WHERE (s.revoked_at IS NOT NULL OR s.verified_at IS NULL AND s.expires_at<=stamp)
      AND s.requested_at<stamp-interval '10 minutes'
    RETURNING * INTO recipient;
  IF FOUND THEN
    INSERT INTO public.status_notifications(page_id,subscriber_id,generation,channel,event_key,kind,source_id,revision)
      VALUES(page,recipient.id,recipient.generation,'email','confirmation:'||recipient.generation,
        'confirmation',recipient.id,recipient.generation::text);
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.status_consent(text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_consent(text,text,jsonb) TO service_role;
