CREATE OR REPLACE FUNCTION public.status_delivery_admin(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE page uuid:=p_id; skip_rows integer:=coalesce((p_data->>'offset')::integer,0);
BEGIN
  IF p_action IN ('subscriber.remove','hook.challenge','hook.confirm') THEN SELECT page_id INTO page FROM public.status_subscribers WHERE id=p_id;
  ELSIF p_action='delivery.review' THEN SELECT page_id INTO page FROM public.status_notifications WHERE id=p_id;
  END IF;
  PERFORM public.status_access(p_actor,NULL,page,true);
  CASE p_action
    WHEN 'subscriber.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(item),'[]') FROM (
        SELECT id,masked,channel,requested_at,verified_at,maintenance,updates,
          CASE WHEN channel='webhook' THEN generation END AS challenge FROM public.status_subscribers
        WHERE page_id=page AND revoked_at IS NULL ORDER BY requested_at DESC,id LIMIT 51 OFFSET skip_rows
      ) item);
    WHEN 'delivery.list' THEN
      RETURN (SELECT coalesce(jsonb_agg(item),'[]') FROM (
        SELECT n.id,s.masked,n.kind,n.channel,n.state,n.attempts,n.outcome,n.created_at,n.next_attempt
        FROM public.status_notifications n JOIN public.status_subscribers s ON n.subscriber_id=s.id
        WHERE n.page_id=page ORDER BY n.created_at DESC,n.id LIMIT 51 OFFSET skip_rows
      ) item);
    WHEN 'hook.create' THEN
      INSERT INTO public.status_subscribers AS s(page_id,channel,address_key,masked,envelope,generation,expires_at)
        VALUES(page,'webhook',encode(sha256(convert_to(page::text||':'||(p_data->>'addressKey'),'UTF8')),'hex'),
          p_data->>'masked',p_data->>'envelope',(p_data->>'generation')::uuid,clock_timestamp()+interval '24 hours')
        ON CONFLICT(page_id,channel,address_key) DO UPDATE SET
          generation=excluded.generation,envelope=excluded.envelope,expires_at=excluded.expires_at,
          revoked_at=NULL,verified_at=NULL,requested_at=clock_timestamp()
          WHERE s.revoked_at IS NOT NULL OR s.verified_at IS NULL AND s.expires_at<=now()
        RETURNING id INTO p_id;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT409'; END IF;
    WHEN 'hook.challenge' THEN
      RETURN (SELECT jsonb_build_object('host',masked,'challenge',generation)
        FROM public.status_subscribers WHERE id=p_id AND channel='webhook' AND revoked_at IS NULL);
    WHEN 'hook.confirm' THEN
      UPDATE public.status_subscribers SET verified_at=clock_timestamp(),expires_at=NULL
        WHERE id=p_id AND page_id=page AND revoked_at IS NULL AND channel='webhook'
        AND generation=(p_data->>'challenge')::uuid AND expires_at>clock_timestamp();
      IF NOT FOUND THEN RAISE SQLSTATE 'PT409'; END IF;
    WHEN 'subscriber.remove' THEN
      UPDATE public.status_subscribers SET revoked_at=clock_timestamp(),verify_digest=NULL,unsubscribe_digest=NULL
        WHERE page_id=page AND id=p_id AND revoked_at IS NULL;
    WHEN 'delivery.settings' THEN
      UPDATE public.status_pages SET subscriptions=(p_data->>'enabled')::boolean WHERE id=page;
      IF NOT (p_data->>'enabled')::boolean THEN
        UPDATE public.status_notifications SET state='cancelled',outcome='withdrawn'
          WHERE page_id=page AND state IN ('pending','retry');
      END IF;
    WHEN 'delivery.review' THEN
      UPDATE public.status_notifications SET state=CASE WHEN (p_data->>'accepted')::boolean THEN 'delivered' ELSE 'failed' END,
        outcome=CASE WHEN (p_data->>'accepted')::boolean THEN 'accepted' ELSE 'rejected' END
        WHERE id=p_id AND page_id=page AND state='review';
      IF NOT FOUND THEN RAISE SQLSTATE 'PT409'; END IF;
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
  PERFORM public.status_record(p_actor,page,p_action,p_id);
  RETURN jsonb_build_object('id',p_id);
END;
$$;
CREATE OR REPLACE FUNCTION public.status_delivery_site(p_slug text,p_data jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT public.status_site(p_slug,p_data) || jsonb_build_object('subscriptions',
    (SELECT subscriptions FROM public.status_pages WHERE slug=p_slug AND published AND archived_at IS NULL));
$$;
REVOKE ALL ON FUNCTION public.status_delivery_admin(uuid,text,uuid,jsonb),public.status_delivery_site(text,jsonb)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_delivery_admin(uuid,text,uuid,jsonb),public.status_delivery_site(text,jsonb)
  TO service_role;
