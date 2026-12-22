-- Project only approved, currently visible text. Never store a copy of private records in jobs.
ALTER TABLE public.status_incident_updates ADD COLUMN IF NOT EXISTS postmortem boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION wp_status.message(kind text,source uuid,seq integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
BEGIN
  IF kind='maintenance' THEN
    RETURN (SELECT jsonb_build_object('title',m.title,'start',m.starts_at,'end',m.ends_at)
      FROM public.status_maintenance m WHERE id=source AND visible AND ends_at>now() AND starts_at<=now()+interval '90 days'
        AND public.status_event_visible(NULL,id));
  END IF;
  RETURN (SELECT jsonb_strip_nulls(jsonb_build_object('title',i.title,'message',u.message))
    FROM public.status_incidents i LEFT JOIN public.status_incident_updates u
      ON u.incident_id=i.id AND u.sequence=seq AND u.visible
    WHERE i.id=source AND i.visible AND public.status_event_visible(i.id,NULL)
      AND (kind='opened' OR kind='recovery' AND i.resolved_at IS NOT NULL
        OR kind IN ('update','postmortem') AND u.message IS NOT NULL));
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE page uuid; source uuid; event_kind text; seq integer; body jsonb; fingerprint text; identity_key text;
BEGIN
  IF TG_TABLE_NAME='status_incident_updates' THEN
    IF NOT NEW.visible THEN RETURN NULL; END IF;
    source:=NEW.incident_id;
    SELECT page_id INTO page FROM public.status_incidents WHERE id=source;
    seq:=NEW.sequence;
    event_kind:=CASE WHEN NEW.postmortem THEN 'postmortem' ELSE 'update' END;
  ELSE
    page:=NEW.page_id;
    source:=NEW.id;
    IF TG_TABLE_NAME='status_maintenance' THEN
      event_kind:='maintenance';
    ELSIF NEW.resolved_at IS NOT NULL THEN
      event_kind:='recovery';
    ELSIF TG_OP='INSERT' OR NOT OLD.visible THEN
      event_kind:='opened';
    ELSE
      RETURN NULL;
    END IF;
  END IF;
  IF NOT EXISTS(SELECT FROM public.status_pages WHERE id=page AND published AND subscriptions AND archived_at IS NULL)
    THEN RETURN NULL; END IF;
  body:=wp_status.message(event_kind,source,seq);
  IF body IS NULL THEN RETURN NULL; END IF;
  fingerprint:=encode(sha256(convert_to(body::text,'UTF8')),'hex');
  identity_key:=event_kind||':'||source||':'||coalesce(seq::text,'')||
    CASE WHEN event_kind='maintenance' THEN fingerprint ELSE '' END;
  INSERT INTO public.status_notifications(page_id,subscriber_id,generation,channel,event_key,kind,source_id,sequence,revision)
    SELECT page,s.id,s.generation,s.channel,identity_key,event_kind,source,seq,fingerprint
    FROM public.status_subscribers s WHERE s.page_id=page AND s.verified_at IS NOT NULL AND s.revoked_at IS NULL
      AND (s.maintenance OR event_kind<>'maintenance') AND (s.updates OR event_kind NOT IN ('update','postmortem'))
    ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
-- Deferred until all component links and the approval flag are visible, still in the publishing transaction.
CREATE CONSTRAINT TRIGGER status_open_mail AFTER INSERT OR UPDATE ON public.status_incidents
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION wp_status.enqueue();
CREATE CONSTRAINT TRIGGER status_update_mail AFTER INSERT ON public.status_incident_updates
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION wp_status.enqueue();
CREATE CONSTRAINT TRIGGER status_maintenance_mail AFTER INSERT OR UPDATE ON public.status_maintenance
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION wp_status.enqueue();

CREATE OR REPLACE FUNCTION wp_status.take_delivery(hooks boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE job public.status_notifications;
BEGIN
  -- A dead dispatcher could already have sent the bytes. Never re-send on lease expiry.
  UPDATE public.status_notifications SET state='review',outcome='uncertain',lease_token=NULL,lease_until=NULL
    WHERE state='sending' AND lease_until<=clock_timestamp();
  SELECT * INTO job FROM public.status_notifications n
    WHERE n.state IN ('pending','retry') AND n.next_attempt<=now() AND (n.channel='email' OR hooks)
      AND NOT EXISTS (SELECT FROM public.status_notifications prior WHERE prior.subscriber_id=n.subscriber_id
        AND prior.state IN ('pending','sending','retry') AND (prior.created_at,prior.id)<(n.created_at,n.id))
    ORDER BY n.created_at,n.id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.status_notifications SET state='sending',attempts=attempts+1,
    lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '30 seconds'
    WHERE id=job.id RETURNING * INTO job;
  RETURN jsonb_build_object('id',job.id,'lease',job.lease_token);
END;
$$;

-- Reauthorize the exact claim after network setup, before releasing any signed bytes.
CREATE OR REPLACE FUNCTION wp_status.delivery_payload(p_id uuid,p_lease uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE job public.status_notifications; sub public.status_subscribers; page public.status_pages; body jsonb;
BEGIN
  SELECT * INTO job FROM public.status_notifications WHERE id=p_id AND state='sending'
    AND lease_token=p_lease AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO sub FROM public.status_subscribers WHERE id=job.subscriber_id AND generation=job.generation
    AND revoked_at IS NULL;
  SELECT p.* INTO page FROM public.status_pages p JOIN public.organizations o ON o.id=p.organization_id
    JOIN public.users u ON u.id=o.owner_id WHERE p.id=job.page_id AND p.subscriptions AND p.published
    AND p.archived_at IS NULL AND u.custom_limits #> '{features,status_pages}'='true'::jsonb;
  IF job.kind='confirmation' THEN
    IF sub.verified_at IS NULL AND sub.verify_digest IS NOT NULL AND sub.expires_at>clock_timestamp()
      AND sub.consent_slug=page.slug THEN body:='{}'; END IF;
  ELSIF sub.verified_at IS NOT NULL AND (sub.maintenance OR job.kind<>'maintenance')
    AND (sub.updates OR job.kind NOT IN ('update','postmortem')) THEN
    body:=wp_status.message(job.kind,job.source_id,job.sequence);
    IF encode(sha256(convert_to(body::text,'UTF8')),'hex')<>job.revision THEN body:=NULL; END IF;
  END IF;
  IF sub.id IS NULL OR page.id IS NULL OR body IS NULL THEN
    UPDATE public.status_notifications SET state='cancelled',outcome='withdrawn',lease_token=NULL,lease_until=NULL WHERE id=job.id;
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('id',job.id,'lease',job.lease_token,'channel',job.channel,'kind',job.kind,
    'envelope',sub.envelope,'generation',sub.generation,'slug',page.slug,'consentSlug',sub.consent_slug,
    'page',page.name,'body',body);
END;
$$;

CREATE OR REPLACE FUNCTION wp_status.finish_delivery(job uuid,lease uuid,result text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF result NOT IN ('accepted','temporary','rejected','uncertain') OR result IS NULL THEN RAISE SQLSTATE 'PT400'; END IF;
  UPDATE public.status_notifications SET outcome=result,lease_until=NULL,lease_token=NULL,
    state=CASE WHEN result='accepted' THEN 'delivered' WHEN result='uncertain' THEN 'review'
      WHEN result='temporary' AND attempts<4 AND EXISTS (SELECT FROM public.status_subscribers s
        WHERE s.id=subscriber_id AND s.generation=status_notifications.generation AND s.revoked_at IS NULL)
      THEN 'retry' ELSE 'failed' END,
    next_attempt=clock_timestamp()+make_interval(secs=>30*(1<<(attempts-1)))
    WHERE id=job AND lease_token=lease AND state='sending' AND lease_until>clock_timestamp();
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION wp_status.message(text,uuid,integer),wp_status.enqueue(),
  wp_status.take_delivery(boolean),wp_status.delivery_payload(uuid,uuid),wp_status.finish_delivery(uuid,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role,wp_status_worker;
GRANT EXECUTE ON FUNCTION wp_status.take_delivery(boolean),wp_status.delivery_payload(uuid,uuid),
  wp_status.finish_delivery(uuid,uuid,text) TO wp_status_dispatch;
