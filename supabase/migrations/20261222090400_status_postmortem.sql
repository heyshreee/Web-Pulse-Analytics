-- A published review is a new sequence entry, never a visibility flip on an old draft.
CREATE OR REPLACE FUNCTION public.status_postmortem(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE page uuid; entry public.status_incident_updates;
BEGIN
  SELECT page_id INTO page FROM public.status_incidents WHERE id=p_id;
  PERFORM public.status_access(p_actor,NULL,page,true);
  IF p_action<>'postmortem.create' OR NOT EXISTS
    (SELECT FROM public.status_incidents WHERE id=p_id AND page_id=page AND resolved_at IS NOT NULL)
    THEN RAISE SQLSTATE 'PT409'; END IF;
  INSERT INTO public.status_incident_updates(incident_id,sequence,message,visible,postmortem)
    SELECT p_id,coalesce(max(sequence),0)+1,'Postmortem · '||(p_data->>'message'),
      coalesce((p_data->>'visible')::boolean,false),true
    FROM public.status_incident_updates WHERE incident_id=p_id RETURNING * INTO entry;
  PERFORM public.status_record(p_actor,page,'postmortem.create',p_id);
  RETURN to_jsonb(entry);
END;
$$;
REVOKE ALL ON FUNCTION public.status_postmortem(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.status_postmortem(uuid,text,uuid,jsonb) TO service_role;
