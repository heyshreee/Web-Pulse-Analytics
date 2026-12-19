-- Cloud checkout. Only created intents occupy capacity. Failed, cancelled,
-- expired and paid intents stop counting without a cleanup job.
ALTER TABLE public.payment_orders ADD COLUMN reserved_until timestamptz;
CREATE INDEX payment_coupon_holds ON public.payment_orders(coupon_id,reserved_until,user_id)
    WHERE status='created' AND coupon_id IS NOT NULL;
CREATE INDEX payment_offer_holds ON public.payment_orders(offer_id,reserved_until)
    WHERE status='created' AND offer_id IS NOT NULL;

-- Call after locking the coupon, including when a late capture needs to
-- reacquire capacity. Exclude only the intent being converted into a sale.
CREATE FUNCTION public.coupon_has_capacity(p_coupon uuid,p_user uuid,p_ignore uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path = '' AS $$
    SELECT (c.max_redemptions IS NULL OR
            greatest(c.redemption_count,used.total) + held.total < c.max_redemptions)
        AND used.personal + held.personal < c.per_user_limit
    FROM public.coupons c
    CROSS JOIN (SELECT count(*) total, count(*) FILTER (WHERE user_id=p_user) personal
                FROM public.coupon_redemptions WHERE coupon_id=p_coupon) used
    CROSS JOIN (SELECT count(*) total, count(*) FILTER (WHERE user_id=p_user) personal
                FROM public.payment_orders WHERE coupon_id=p_coupon AND status='created'
                AND reserved_until > clock_timestamp() AND id IS DISTINCT FROM p_ignore) held
    WHERE c.id=p_coupon;
$$;
REVOKE ALL ON FUNCTION public.coupon_has_capacity(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.coupon_has_capacity(uuid,uuid,uuid) TO service_role;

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
    deadline timestamptz;
BEGIN
    SELECT price_inr INTO gross FROM public.plans WHERE id=p_plan AND id IN ('lite','pro','max');
    IF gross IS NULL OR gross <= 0 OR gross <> round(gross,2) OR p_user IS NULL
       OR (p_code IS NOT NULL AND p_offer IS NOT NULL) THEN
        RAISE EXCEPTION 'INVALID_CHECKOUT';
    END IF;
    IF p_code IS NOT NULL THEN
        SELECT * INTO coupon FROM public.coupons WHERE code=p_code FOR UPDATE;
        IF NOT FOUND OR NOT coupon.is_active OR coupon.starts_at > clock_timestamp() OR coupon.expires_at <= clock_timestamp()
           OR NOT public.coupon_has_capacity(coupon.id,p_user,NULL) THEN
            RAISE EXCEPTION 'INVALID_COUPON';
        END IF;
        IF (p_plan = ANY(coupon.applicable_plans)) IS NOT TRUE THEN
            RAISE EXCEPTION 'COUPON_NOT_APPLICABLE';
        END IF;
        kind := coupon.discount_type;
        val := coupon.discount_value;
    ELSIF p_offer IS NOT NULL THEN
        SELECT * INTO offer FROM public.admin_offers WHERE id=p_offer AND user_id=p_user AND plan_id=p_plan FOR UPDATE;
        IF NOT FOUND OR offer.offer_type <> 'plan_discount' OR offer.status <> 'active'
           OR offer.revoked_at IS NOT NULL OR offer.redeemed_at IS NOT NULL OR offer.expires_at <= clock_timestamp()
           OR EXISTS (SELECT 1 FROM public.payment_orders WHERE offer_id=offer.id AND status='created'
                      AND reserved_until > clock_timestamp())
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
        IF kind IS NOT NULL THEN
            deadline := least(clock_timestamp()+interval '15 minutes',coupon.expires_at,offer.expires_at);
        END IF;
        INSERT INTO public.payment_orders(user_id,plan_id,gross_amount,discount_amount,final_amount,coupon_id,offer_id,reserved_until)
        VALUES (p_user,p_plan,gross,discount,gross-discount,coupon.id,offer.id,deadline) RETURNING id INTO intent;
    END IF;
    RETURN (CASE WHEN deadline IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reservedUntil',deadline) END)
        || jsonb_build_object('intentId',intent,'grossAmount',gross,'discountAmount',discount,
                              'finalAmount',gross-discount,'currency','INR','planId',p_plan);
END;
$$;
REVOKE ALL ON FUNCTION public.quote_checkout(uuid,text,text,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quote_checkout(uuid,text,text,uuid,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.apply_captured_payment_v2(
    p_user uuid, p_plan text, p_amount numeric, p_gross_amount numeric,
    p_discount_amount numeric, p_payment text, p_order text,
    p_currency text, p_status text, p_coupon_id uuid DEFAULT NULL, p_offer_id uuid DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    ord public.payment_orders%ROWTYPE;
    coupon public.coupons%ROWTYPE;
    offer public.admin_offers%ROWTYPE;
    discount_kind text;
    discount_value numeric;
    expected_discount numeric := 0;
    payment_id uuid;
BEGIN
    SELECT * INTO ord FROM public.payment_orders WHERE provider_order_id = p_order FOR UPDATE;
    IF NOT FOUND OR ord.user_id IS DISTINCT FROM p_user OR ord.plan_id IS DISTINCT FROM p_plan
       OR ord.final_amount IS DISTINCT FROM p_amount OR ord.gross_amount IS DISTINCT FROM p_gross_amount
       OR ord.discount_amount IS DISTINCT FROM p_discount_amount OR ord.currency IS DISTINCT FROM p_currency
       OR ord.coupon_id IS DISTINCT FROM p_coupon_id OR ord.offer_id IS DISTINCT FROM p_offer_id
       OR p_currency <> 'INR' OR p_status IS DISTINCT FROM 'captured'
       OR nullif(trim(p_payment),'') IS NULL OR nullif(trim(p_order),'') IS NULL
       OR p_plan NOT IN ('lite','pro','max') OR p_amount <= 0 OR p_discount_amount < 0
       OR p_amount + p_discount_amount <> p_gross_amount OR p_amount <> round(p_amount,2)
       OR (p_coupon_id IS NOT NULL AND p_offer_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Order mismatch';
    END IF;
    IF ord.status = 'paid' AND EXISTS (
        SELECT 1 FROM public.payments WHERE provider_payment_id = p_payment AND provider_order_id = p_order
        AND user_id = p_user AND plan_id = p_plan AND amount = p_amount AND status = 'paid'
        AND currency = p_currency AND gross_amount = p_gross_amount AND discount_amount = p_discount_amount
        AND coupon_id IS NOT DISTINCT FROM p_coupon_id AND offer_id IS NOT DISTINCT FROM p_offer_id
    ) THEN RETURN false; END IF;
    IF ord.status <> 'created' OR NOT EXISTS (
        SELECT 1 FROM public.plans WHERE id = p_plan AND price_inr = p_gross_amount
    ) THEN RAISE EXCEPTION 'Order not payable'; END IF;

    IF p_coupon_id IS NOT NULL THEN
        SELECT * INTO coupon FROM public.coupons WHERE id = p_coupon_id FOR UPDATE;
        IF NOT FOUND OR NOT coupon.is_active OR (p_plan = ANY(coupon.applicable_plans)) IS NOT TRUE
           OR coupon.starts_at > clock_timestamp() OR coupon.expires_at <= clock_timestamp()
           OR NOT public.coupon_has_capacity(coupon.id,p_user,ord.id) THEN
            RAISE EXCEPTION 'Coupon unavailable';
        END IF;
        discount_kind := coupon.discount_type;
        discount_value := coupon.discount_value;
    ELSIF p_offer_id IS NOT NULL THEN
        SELECT * INTO offer FROM public.admin_offers WHERE id = p_offer_id FOR UPDATE;
        IF NOT FOUND OR offer.user_id <> p_user OR offer.plan_id <> p_plan
           OR offer.offer_type <> 'plan_discount' OR offer.status <> 'active'
           OR offer.expires_at <= clock_timestamp() OR offer.revoked_at IS NOT NULL OR offer.redeemed_at IS NOT NULL
           OR EXISTS (SELECT 1 FROM public.payment_orders WHERE offer_id=offer.id AND status='created'
                      AND reserved_until > clock_timestamp() AND id <> ord.id)
           OR offer.discount_type IS NULL OR offer.discount_value IS NULL OR offer.discount_value <= 0 THEN
            RAISE EXCEPTION 'Offer unavailable';
        END IF;
        discount_kind := offer.discount_type;
        discount_value := offer.discount_value;
    END IF;
    IF discount_kind IS NOT NULL THEN
        expected_discount := round(CASE WHEN discount_kind = 'percentage'
            THEN p_gross_amount * discount_value / 100 ELSE discount_value END, 2);
        IF expected_discount <= 0 THEN RAISE EXCEPTION 'Invalid promotion'; END IF;
    END IF;
    IF expected_discount <> p_discount_amount THEN RAISE EXCEPTION 'Discount mismatch'; END IF;

    INSERT INTO public.payments(user_id, amount, gross_amount, discount_amount, currency, status,
        method, plan_id, provider_payment_id, provider_order_id, coupon_id, offer_id, metadata)
    VALUES (p_user, p_amount, p_gross_amount, p_discount_amount, p_currency, 'paid',
        'razorpay', p_plan, p_payment, p_order, p_coupon_id, p_offer_id,
        jsonb_build_object('plan', p_plan, 'order_id', p_order)) RETURNING id INTO payment_id;
    IF p_coupon_id IS NOT NULL THEN
        INSERT INTO public.coupon_redemptions(coupon_id,user_id,payment_id,discount_amount)
        VALUES (p_coupon_id,p_user,payment_id,p_discount_amount);
        UPDATE public.coupons SET redemption_count = redemption_count + 1, updated_at = now() WHERE id = p_coupon_id;
    ELSIF p_offer_id IS NOT NULL THEN
        UPDATE public.admin_offers SET status = 'redeemed', redeemed_at = now() WHERE id = p_offer_id;
    END IF;
    UPDATE public.users SET plan = p_plan WHERE id = p_user;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing customer'; END IF;
    UPDATE public.payment_orders SET status = 'paid', updated_at = now() WHERE id = ord.id;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_captured_payment_v2(uuid,text,numeric,numeric,numeric,text,text,text,text,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_captured_payment_v2(uuid,text,numeric,numeric,numeric,text,text,text,text,uuid,uuid)
  TO service_role;


-- Minimal evidence for verified captures only. No signatures, webhook bodies
-- or customer details. This record survives a rolled-back settlement.
CREATE TABLE public.capture_reconciliation (
    provider_payment_id text PRIMARY KEY,
    provider_order_id text NOT NULL,
    amount_paise bigint NOT NULL CHECK (amount_paise > 0),
    currency text NOT NULL CHECK (currency='INR'),
    state text NOT NULL CHECK (state IN ('retry','review','settled','refunded')),
    reason text,
    attempts integer NOT NULL DEFAULT 0,
    refund_reference text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((state='refunded') = (refund_reference IS NOT NULL))
);
ALTER TABLE public.capture_reconciliation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.capture_reconciliation FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE ON public.capture_reconciliation TO service_role;
CREATE POLICY service_capture_reconciliation ON public.capture_reconciliation
    FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE INDEX open_capture_cases ON public.capture_reconciliation(updated_at)
    WHERE state IN ('retry','review');

-- A verified refund is terminal. This operation records evidence only and
-- never initiates movement of funds.
CREATE FUNCTION public.confirm_capture_refund(p_payment text,p_order text,p_paise bigint,p_reference text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    item public.capture_reconciliation%ROWTYPE;
BEGIN
    SELECT * INTO item FROM public.capture_reconciliation WHERE provider_payment_id=p_payment FOR UPDATE;
    IF NOT FOUND OR item.provider_order_id IS DISTINCT FROM p_order OR item.amount_paise IS DISTINCT FROM p_paise
       OR nullif(trim(p_reference),'') IS NULL OR item.state='settled'
       OR EXISTS (SELECT FROM public.payments WHERE provider_payment_id=p_payment AND status='paid') THEN
        RAISE EXCEPTION 'Refund evidence mismatch';
    END IF;
    IF item.state='refunded' THEN
        IF item.refund_reference <> p_reference THEN RAISE EXCEPTION 'Refund evidence mismatch'; END IF;
        RETURN false;
    END IF;
    UPDATE public.capture_reconciliation SET state='refunded',reason=NULL,refund_reference=p_reference,
        updated_at=clock_timestamp() WHERE provider_payment_id=p_payment;
    UPDATE public.payment_orders SET status='cancelled',updated_at=clock_timestamp()
        WHERE provider_order_id=p_order AND status='created';
    RETURN true;
END;
$$;

CREATE FUNCTION public.reconcile_capture(
    p_payment text,p_order text,p_paise bigint,p_currency text,p_status text,
    p_user text,p_plan text,p_receipt text,p_promotions boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    item public.capture_reconciliation%ROWTYPE;
    ord public.payment_orders%ROWTYPE;
    outcome text := 'review';
    problem text;
    applied boolean;
BEGIN
    IF p_payment IS NULL OR p_payment !~ '^pay_[a-zA-Z0-9]+$' OR p_order IS NULL OR p_order !~ '^order_[a-zA-Z0-9]+$'
       OR p_paise IS NULL OR p_paise <= 0 OR p_currency IS DISTINCT FROM 'INR'
       OR p_status IS DISTINCT FROM 'captured' THEN RAISE EXCEPTION 'Invalid capture'; END IF;
    INSERT INTO public.capture_reconciliation(provider_payment_id,provider_order_id,amount_paise,currency,state)
        VALUES(p_payment,p_order,p_paise,p_currency,'retry') ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT item FROM public.capture_reconciliation WHERE provider_payment_id=p_payment FOR UPDATE;
    IF item.provider_order_id <> p_order OR item.amount_paise <> p_paise THEN
        RAISE EXCEPTION 'Capture evidence mismatch';
    END IF;
    IF item.state='refunded' THEN RETURN 'refunded'; END IF;
    SELECT * INTO ord FROM public.payment_orders WHERE provider_order_id=p_order FOR UPDATE;
    IF NOT FOUND AND p_receipt ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        SELECT * INTO ord FROM public.payment_orders WHERE id=p_receipt::uuid
          AND (provider_order_id IS NULL OR provider_order_id=p_order) FOR UPDATE;
    END IF;
    IF ord.id IS NULL THEN problem := 'missing_intent';
    ELSIF ord.user_id::text IS DISTINCT FROM p_user OR ord.plan_id IS DISTINCT FROM p_plan
       OR ord.final_amount * 100 <> p_paise OR ord.currency <> p_currency
       OR ord.id::text IS DISTINCT FROM p_receipt THEN problem := 'intent_mismatch';
    ELSIF item.state='settled' THEN RETURN 'duplicate';
    ELSIF ord.status NOT IN ('created','paid') THEN problem := 'closed_order';
    ELSE
        -- Keep the verified binding even if settlement rolls back. A refund can
        -- then close the correct intent and release its reservation immediately.
        IF ord.provider_order_id IS NULL THEN
            BEGIN
                UPDATE public.payment_orders SET provider_order_id=p_order WHERE id=ord.id;
            EXCEPTION WHEN unique_violation THEN problem := 'payment_conflict';
            END;
        END IF;
        IF ord.status <> 'paid' AND (ord.coupon_id IS NOT NULL OR ord.offer_id IS NOT NULL)
           AND p_promotions IS NOT TRUE THEN problem := 'promotions_disabled'; END IF;
    END IF;
    IF problem IS NULL THEN
        BEGIN
            applied := public.apply_captured_payment_v2(ord.user_id,ord.plan_id,ord.final_amount,ord.gross_amount,
                ord.discount_amount,p_payment,p_order,p_currency,p_status,ord.coupon_id,ord.offer_id);
            outcome := 'settled';
        EXCEPTION
            WHEN raise_exception THEN
                problem := CASE WHEN SQLERRM IN ('Coupon unavailable','Offer unavailable','Discount mismatch','Invalid promotion')
                    THEN 'promotion_unavailable' ELSE 'order_conflict' END;
            WHEN unique_violation THEN problem := 'payment_conflict';
            WHEN OTHERS THEN outcome := 'retry'; problem := 'settlement_failed';
        END;
    END IF;
    IF item.state='settled' THEN RAISE EXCEPTION 'Capture evidence mismatch'; END IF;
    UPDATE public.capture_reconciliation SET state=outcome,reason=problem,attempts=attempts+1,
        updated_at=clock_timestamp() WHERE provider_payment_id=p_payment;
    IF outcome='settled' THEN RETURN CASE WHEN applied THEN 'applied' ELSE 'duplicate' END; END IF;
    RETURN outcome;
END;
$$;
REVOKE ALL ON FUNCTION public.reconcile_capture(text,text,bigint,text,text,text,text,text,boolean),
    public.confirm_capture_refund(text,text,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_capture(text,text,bigint,text,text,text,text,text,boolean),
    public.confirm_capture_refund(text,text,bigint,text) TO service_role;
