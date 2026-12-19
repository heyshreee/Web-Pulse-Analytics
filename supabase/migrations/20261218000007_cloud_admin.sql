-- Commercial writes and their minimal audit records commit together.
CREATE FUNCTION public.manage_promotion(p_actor uuid,p_action text,p_id uuid,p_data jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    result uuid;
    previous_plan text;
    target_plan text;
BEGIN
    IF p_action='claim' THEN
        SELECT plan INTO previous_plan FROM public.users WHERE id=p_actor FOR UPDATE;
        SELECT plan_id INTO target_plan FROM public.admin_offers
        WHERE id=p_id AND user_id=p_actor AND offer_type='complimentary_upgrade'
          AND status='active' AND redeemed_at IS NULL AND revoked_at IS NULL
          AND (expires_at IS NULL OR expires_at>clock_timestamp()) FOR UPDATE;
        IF NOT FOUND OR NOT coalesce(array_position(ARRAY['nano','lite','pro','max','enterprise'],previous_plan)
            < array_position(ARRAY['nano','lite','pro','max'],target_plan), false) THEN
            RAISE EXCEPTION 'Offer unavailable';
        END IF;
        UPDATE public.users SET plan=target_plan WHERE id=p_actor;
        UPDATE public.admin_offers SET status='redeemed',redeemed_at=now() WHERE id=p_id RETURNING id INTO result;
    ELSE
        PERFORM 1 FROM public.users WHERE id=p_actor AND role='admin' FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Admin required'; END IF;
        CASE p_action
        WHEN 'coupon.create' THEN
            INSERT INTO public.coupons(code,discount_type,discount_value,applicable_plans,max_redemptions,
                per_user_limit,starts_at,expires_at,created_by)
            VALUES(p_data->>'code',p_data->>'discountType',(p_data->>'discountValue')::numeric,
                ARRAY(SELECT jsonb_array_elements_text(p_data->'plans')),(p_data->>'maxRedemptions')::integer,
                (p_data->>'perUserLimit')::integer,(p_data->>'startsAt')::timestamptz,
                (p_data->>'expiresAt')::timestamptz,p_actor) RETURNING id INTO result;
        WHEN 'coupon.toggle' THEN
            UPDATE public.coupons SET is_active=(p_data->>'active')::boolean,updated_at=now()
            WHERE id=p_id RETURNING id INTO result;
        WHEN 'offer.create' THEN
            INSERT INTO public.admin_offers(user_id,plan_id,offer_type,discount_type,discount_value,expires_at,granted_by)
            VALUES(p_id,p_data->>'planId',p_data->>'offerType',p_data->>'discountType',
                (p_data->>'discountValue')::numeric,(p_data->>'expiresAt')::timestamptz,p_actor) RETURNING id INTO result;
        WHEN 'offer.revoke' THEN
            UPDATE public.admin_offers SET status='revoked',revoked_at=now()
            WHERE id=p_id AND status='active' RETURNING id INTO result;
        WHEN 'limits.update' THEN
            UPDATE public.users SET custom_limits=jsonb_strip_nulls(coalesce(custom_limits,'{}'::jsonb)||p_data)
            WHERE id=p_id RETURNING id INTO result;
        ELSE RAISE EXCEPTION 'Unsupported action';
        END CASE;
    END IF;
    IF result IS NULL THEN RAISE EXCEPTION 'Target unavailable'; END IF;
    INSERT INTO public.audit_logs(user_id,action,target,metadata)
        VALUES(p_actor,'billing.'||p_action,result::text,jsonb_build_object('operation',p_action));
    RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.manage_promotion(uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manage_promotion(uuid,text,uuid,jsonb) TO service_role;
