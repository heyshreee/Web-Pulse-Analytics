-- Phase 4. An unbound intent cannot be settled. Bind the provider ID exactly once.
ALTER TABLE public.payment_orders ALTER COLUMN provider_order_id DROP NOT NULL;
CREATE OR REPLACE FUNCTION public.guard_payment_order()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF OLD.provider_order_id IS NULL AND OLD.status = 'created' AND NEW.status = 'created'
       AND NEW.provider_order_id ~ '^order_[a-zA-Z0-9]+$'
       AND (to_jsonb(NEW) - 'provider_order_id' - 'updated_at') =
           (to_jsonb(OLD) - 'provider_order_id' - 'updated_at') THEN
        RETURN NEW;
    END IF;
    IF (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM
       (to_jsonb(OLD) - 'status' - 'updated_at')
       OR (OLD.status <> 'created' AND OLD.status <> NEW.status)
       OR (OLD.provider_order_id IS NULL AND NEW.status = 'paid') THEN
        RAISE EXCEPTION 'Immutable payment order';
    END IF;
    RETURN NEW;
END;
$$;

-- Preview and creation share numeric rounding and the database clock.
-- Only apply_captured_payment_v2 consumes a promotion.
CREATE OR REPLACE FUNCTION public.quote_checkout(
    p_user uuid, p_plan text, p_code text, p_offer uuid, p_create boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    gross numeric;
    discount numeric := 0;
    coupon public.coupons%ROWTYPE;
    offer public.admin_offers%ROWTYPE;
    kind text;
    val numeric;
    intent uuid;
BEGIN
    SELECT price_inr INTO gross FROM public.plans WHERE id=p_plan AND id IN ('lite','pro','max');
    IF gross IS NULL OR gross <= 0 OR gross <> round(gross,2) OR p_user IS NULL
       OR (p_code IS NOT NULL AND p_offer IS NOT NULL) THEN
        RAISE EXCEPTION 'INVALID_CHECKOUT';
    END IF;
    IF p_code IS NOT NULL THEN
        SELECT * INTO coupon FROM public.coupons WHERE code=p_code;
        IF NOT FOUND OR NOT coupon.is_active OR coupon.starts_at > now() OR coupon.expires_at <= now()
           OR coupon.redemption_count >= coupon.max_redemptions
           OR (SELECT count(*) FROM public.coupon_redemptions WHERE coupon_id=coupon.id) >= coupon.max_redemptions
           OR (SELECT count(*) FROM public.coupon_redemptions WHERE coupon_id=coupon.id AND user_id=p_user) >= coupon.per_user_limit THEN
            RAISE EXCEPTION 'INVALID_COUPON';
        END IF;
        IF (p_plan = ANY(coupon.applicable_plans)) IS NOT TRUE THEN
            RAISE EXCEPTION 'COUPON_NOT_APPLICABLE';
        END IF;
        kind := coupon.discount_type;
        val := coupon.discount_value;
    ELSIF p_offer IS NOT NULL THEN
        SELECT * INTO offer FROM public.admin_offers WHERE id=p_offer AND user_id=p_user AND plan_id=p_plan;
        IF NOT FOUND OR offer.offer_type <> 'plan_discount' OR offer.status <> 'active'
           OR offer.revoked_at IS NOT NULL OR offer.redeemed_at IS NOT NULL OR offer.expires_at <= now()
           OR offer.discount_type IS NULL OR offer.discount_value IS NULL THEN
            RAISE EXCEPTION 'INVALID_OFFER';
        END IF;
        kind := offer.discount_type;
        val := offer.discount_value;
    END IF;
    IF kind IS NOT NULL THEN
        discount := round(CASE WHEN kind='percentage' THEN gross * val / 100 ELSE val END,2);
        IF discount <= 0 OR gross - discount < 1 OR discount >= gross THEN
            RAISE EXCEPTION 'INVALID_DISCOUNT';
        END IF;
    END IF;
    IF p_create THEN
        INSERT INTO public.payment_orders(user_id,plan_id,gross_amount,discount_amount,final_amount,coupon_id,offer_id)
        VALUES (p_user,p_plan,gross,discount,gross-discount,coupon.id,offer.id) RETURNING id INTO intent;
    END IF;
    RETURN jsonb_build_object('intentId',intent,'grossAmount',gross,'discountAmount',discount,
                              'finalAmount',gross-discount,'currency','INR','planId',p_plan);
END;
$$;
REVOKE ALL ON FUNCTION public.quote_checkout(uuid,text,text,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quote_checkout(uuid,text,text,uuid,boolean) TO service_role;
