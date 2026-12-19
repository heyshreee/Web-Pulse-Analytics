-- Phase 3.5 integrity
-- Keep commercial authority and project creation behind the server boundary.
REVOKE INSERT, UPDATE ON public.users, public.projects FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA extensions TO service_role;
REVOKE ALL ON FUNCTION public.increment_project_counter(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_project_counter(uuid) TO service_role;

-- Numeric overrides share the server's nonnegative integer contract.
CREATE OR REPLACE FUNCTION public.entitlement_limit(overrides jsonb, key_name text, fallback integer)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN jsonb_typeof(overrides -> key_name) = 'number' THEN
    CASE WHEN (overrides ->> key_name)::numeric BETWEEN
        (CASE WHEN key_name = 'retention_days' THEN 1 ELSE 0 END) AND 2147483647
      AND trunc((overrides ->> key_name)::numeric) = (overrides ->> key_name)::numeric
      THEN (overrides ->> key_name)::numeric::integer ELSE fallback END
    ELSE fallback END;
$$;
REVOKE ALL ON FUNCTION public.entitlement_limit(jsonb,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entitlement_limit(jsonb,text,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.create_project_with_quota(
    p_user_id uuid,
    p_name text,
    p_tracking_id text,
    p_allowed_origins text DEFAULT NULL,
    p_description text DEFAULT NULL,
    p_enforce_quota boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_user_plan text;
    v_custom_limits jsonb;
    v_normalized_plan text := NULL;
    v_project_limit integer := NULL;
    v_existing_count integer := 0;
    v_project public.projects%ROWTYPE;
    v_origin text;
    v_host text;
BEGIN
    IF p_user_id IS NULL OR p_name IS NULL OR length(trim(p_name)) = 0 OR p_tracking_id IS NULL OR length(trim(p_tracking_id)) = 0 THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'code', 'INVALID_INPUT',
            'reason', 'User ID, project name, and tracking ID are required'
        );
    END IF;

    -- Serialize concurrent project creation attempts for the same owner
    PERFORM pg_advisory_xact_lock(pg_catalog.hashtext('create_project:' || p_user_id::text));

    SELECT u.plan, u.custom_limits
    INTO v_user_plan, v_custom_limits
    FROM public.users u
    WHERE u.id = p_user_id FOR SHARE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'code', 'USER_NOT_FOUND',
            'reason', 'Owner account not found'
        );
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.projects p
        WHERE (p.user_id = p_user_id OR p.owner_id = p_user_id)
          AND p.name = p_name
    ) THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'code', 'DUPLICATE_PROJECT_NAME',
            'reason', 'Project with this name already exists'
        );
    END IF;

    -- Cloud always enforces the limit, even for legacy callers passing false.
    DECLARE v_origin_limit integer;
    BEGIN
        v_normalized_plan := CASE lower(COALESCE(v_user_plan, 'nano'))
            WHEN 'free' THEN 'nano'
            WHEN 'basic' THEN 'lite'
            WHEN 'business' THEN 'max'
            WHEN 'nano' THEN 'nano'
            WHEN 'lite' THEN 'lite'
            WHEN 'pro' THEN 'pro'
            WHEN 'max' THEN 'max'
            WHEN 'enterprise' THEN 'enterprise'
            ELSE 'nano'
        END;

        SELECT public.entitlement_limit(v_custom_limits, 'projects',
                 CASE WHEN v_normalized_plan = 'enterprise' THEN 500 ELSE pl.max_projects END),
               public.entitlement_limit(v_custom_limits, 'origins_per_project', pl.allowed_origins_limit)
        INTO v_project_limit, v_origin_limit
        FROM public.plans pl WHERE pl.id = v_normalized_plan;
        IF v_project_limit IS NULL OR v_origin_limit IS NULL THEN
            RAISE EXCEPTION 'Missing plan configuration';
        END IF;
        IF cardinality(string_to_array(coalesce(p_allowed_origins,''), ',')) > v_origin_limit THEN
            RETURN jsonb_build_object('allowed', false, 'code', 'ORIGIN_LIMIT_REACHED');
        END IF;

        SELECT COALESCE(COUNT(*), 0)::integer
        INTO v_existing_count
        FROM public.projects p
        WHERE p.user_id = p_user_id OR p.owner_id = p_user_id;

        IF v_project_limit IS NOT NULL AND v_existing_count >= v_project_limit THEN
            RETURN jsonb_build_object(
                'allowed', false,
                'code', 'PROJECT_LIMIT_REACHED',
                'current_count', v_existing_count,
                'limit', v_project_limit,
                'plan', v_normalized_plan,
                'reason', 'Project limit reached (' || v_existing_count || '/' || v_project_limit || ' on ' || v_normalized_plan || ' plan). Upgrade your plan to create more projects.'
            );
        END IF;
    END;

    INSERT INTO public.projects (
        name,
        user_id,
        owner_id,
        tracking_id,
        allowed_origins,
        description
    )
    VALUES (
        p_name,
        p_user_id,
        p_user_id,
        p_tracking_id,
        NULLIF(trim(COALESCE(p_allowed_origins, '')), ''),
        NULLIF(trim(COALESCE(p_description, '')), '')
    )
    RETURNING * INTO v_project;

    INSERT INTO public.project_members (project_id, user_id, role, status)
    VALUES (v_project.id, p_user_id, 'owner', 'active')
    ON CONFLICT (project_id, user_id) DO NOTHING;

    INSERT INTO public.counters (project_id, count)
    VALUES (v_project.id, 0);

    INSERT INTO public.project_settings (project_id)
    VALUES (v_project.id)
    ON CONFLICT (project_id) DO NOTHING;

    INSERT INTO public.project_tracking_ids (project_id, tracking_id, status, is_primary, created_by)
    VALUES (v_project.id, p_tracking_id, 'active', true, p_user_id);

    IF p_allowed_origins IS NOT NULL AND length(trim(p_allowed_origins)) > 0 THEN
        FOR v_origin IN
            SELECT DISTINCT lower(regexp_replace(trim(item), '/+$', ''))
            FROM regexp_split_to_table(p_allowed_origins, ',') AS item
            WHERE length(trim(item)) > 0
        LOOP
            v_host := lower(split_part(regexp_replace(v_origin, '^https?://', '', 'i'), ':', 1));
            INSERT INTO public.project_origins (
                project_id,
                origin,
                hostname,
                status,
                verification_method,
                verification_token
            )
            VALUES (
                v_project.id,
                v_origin,
                v_host,
                'pending',
                'dns_txt',
                encode(extensions.gen_random_bytes(16), 'hex')
            )
            ON CONFLICT (project_id, origin) DO NOTHING;
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'allowed', true,
        'project', pg_catalog.to_jsonb(v_project),
        'plan', v_normalized_plan,
        'limit', v_project_limit
    );
END;
$$;

REVOKE ALL ON FUNCTION public.create_project_with_quota(uuid, text, text, text, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_project_with_quota(uuid, text, text, text, text, boolean)
  TO service_role;

CREATE OR REPLACE FUNCTION public.consume_monthly_event_quota_v2(
    p_user_id uuid,
    p_project_id uuid,
    p_month text,
    p_limit bigint DEFAULT NULL,
    p_event_id text DEFAULT NULL,
    p_enforce_limit boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_total bigint := 0;
    v_new_total bigint := 0;
BEGIN
    PERFORM pg_advisory_xact_lock(pg_catalog.hashtext('quota:' || p_user_id::text || ':' || p_month));

    IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id
        AND coalesce(owner_id,user_id) = p_user_id) THEN
        RAISE EXCEPTION 'Project owner mismatch';
    END IF;
    SELECT coalesce(sum(u.views), 0) INTO v_total
    FROM public.usages u JOIN public.projects p ON p.id = u.project_id
    WHERE coalesce(p.owner_id,p.user_id) = p_user_id AND u.month = p_month;

    -- A rejected event must remain retryable, including after a limit increase.
    IF nullif(trim(p_event_id), '') IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM public.ingested_events
                   WHERE project_id = p_project_id AND event_id = trim(p_event_id)) THEN
            RETURN jsonb_build_object('allowed', true, 'duplicate', true, 'current_total', v_total, 'limit', p_limit);
        END IF;
    END IF;
    -- The service may request a stricter ceiling, never a higher one.
    SELECT least(p_limit, public.entitlement_limit(u.custom_limits, 'monthly_events', pl.monthly_events::integer))
    INTO p_limit FROM public.users u JOIN public.plans pl ON pl.id = CASE lower(u.plan)
        WHEN 'free' THEN 'nano' WHEN 'basic' THEN 'lite' WHEN 'business' THEN 'max' ELSE lower(u.plan) END
    WHERE u.id = p_user_id;
    IF p_limit IS NULL OR p_limit < 0 THEN RAISE EXCEPTION 'Missing event limit'; END IF;
    IF v_total >= p_limit THEN
        RETURN jsonb_build_object('allowed',false,'duplicate',false,'current_total',v_total,'limit',p_limit);
    END IF;
    IF nullif(trim(p_event_id), '') IS NOT NULL THEN
        INSERT INTO public.ingested_events(project_id,event_id,month)
        VALUES (p_project_id, trim(p_event_id), p_month);
    END IF;

    INSERT INTO public.usages (project_id, month, views, updated_at, user_id, count, period)
    VALUES (p_project_id, p_month, 1, pg_catalog.now(), p_user_id, 1, p_month)
    ON CONFLICT (project_id, month) WHERE project_id IS NOT NULL AND month IS NOT NULL
    DO UPDATE SET
        views = public.usages.views + 1,
        count = public.usages.views + 1,
        updated_at = pg_catalog.now();

    v_new_total := v_total + 1;

    RETURN jsonb_build_object(
        'allowed', true,
        'duplicate', false,
        'current_total', v_new_total,
        'limit', p_limit
    );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_monthly_event_quota_v2(uuid, uuid, text, bigint, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_monthly_event_quota_v2(uuid, uuid, text, bigint, text, boolean)
  TO service_role;

CREATE OR REPLACE FUNCTION public.cleanup_expired_analytics_v2(
    p_now timestamptz DEFAULT pg_catalog.now(),
    p_enforce_plan_ceiling boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_deleted_views bigint := 0;
    v_deleted_events bigint := 0;
    v_deleted_sessions bigint := 0;
    v_deleted_visitors bigint := 0;
    v_deleted_dedup bigint := 0;
    v_deleted_reports bigint := 0;
    v_rows bigint := 0;
    v_rec RECORD;
    v_cutoff timestamptz;
BEGIN
    FOR v_rec IN
        SELECT p.id AS project_id, least(ps.retention_days,
          public.entitlement_limit(u.custom_limits, 'retention_days', pl.retention_days)) AS effective_retention_days
        FROM public.projects p
        JOIN public.users u ON u.id = coalesce(p.owner_id,p.user_id)
        JOIN public.plans pl ON pl.id = CASE lower(u.plan)
            WHEN 'free' THEN 'nano' WHEN 'basic' THEN 'lite' WHEN 'business' THEN 'max' ELSE lower(u.plan) END
        LEFT JOIN public.project_settings ps ON ps.project_id = p.id
        WHERE pl.retention_days > 0
    LOOP
        IF v_rec.effective_retention_days IS NULL OR v_rec.effective_retention_days <= 0 THEN
            CONTINUE;
        END IF;

        v_cutoff := p_now - interval '24 hours' * v_rec.effective_retention_days;

        DELETE FROM public.page_views
        WHERE project_id = v_rec.project_id
          AND COALESCE(viewed_at, created_at) < v_cutoff;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted_views := v_deleted_views + v_rows;

        DELETE FROM public.events
        WHERE project_id = v_rec.project_id
          AND occurred_at < v_cutoff;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted_events := v_deleted_events + v_rows;

        DELETE FROM public.sessions
        WHERE project_id = v_rec.project_id
          AND COALESCE(last_activity_at, started_at, created_at) < v_cutoff;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted_sessions := v_deleted_sessions + v_rows;

        DELETE FROM public.visitors
        WHERE project_id = v_rec.project_id
          AND COALESCE(last_seen_at, last_seen, created_at) < v_cutoff;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted_visitors := v_deleted_visitors + v_rows;

        DELETE FROM public.ingested_events
        WHERE project_id = v_rec.project_id
          AND created_at < v_cutoff;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted_dedup := v_deleted_dedup + v_rows;
    END LOOP;

    DELETE FROM public.shared_reports
    WHERE expires_at < p_now - interval '30 days';
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_deleted_reports := v_rows;

    RETURN jsonb_build_object(
        'page_views_deleted', v_deleted_views,
        'events_deleted', v_deleted_events,
        'sessions_deleted', v_deleted_sessions,
        'visitors_deleted', v_deleted_visitors,
        'dedup_deleted', v_deleted_dedup,
        'expired_reports_purged', v_deleted_reports,
        'executed_at', p_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_expired_analytics_v2(timestamptz, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_analytics_v2(timestamptz, boolean)
  TO service_role;

-- Orders are server-issued quotes in INR. Only their lifecycle may change.
CREATE UNIQUE INDEX IF NOT EXISTS one_settlement_per_order
  ON public.payments(provider_order_id) WHERE status = 'paid' AND provider_order_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.guard_payment_order()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM
       (to_jsonb(OLD) - 'status' - 'updated_at')
       OR (OLD.status <> 'created' AND OLD.status <> NEW.status) THEN
        RAISE EXCEPTION 'Immutable payment order';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_payment_order() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS immutable_payment_order ON public.payment_orders;
CREATE TRIGGER immutable_payment_order BEFORE UPDATE ON public.payment_orders
FOR EACH ROW EXECUTE FUNCTION public.guard_payment_order();

-- Remove the unchecked overload. Capture evidence must be supplied by a trusted
-- server after provider verification. This function is not wired to checkout.
DROP FUNCTION IF EXISTS public.apply_captured_payment_v2(uuid,text,numeric,numeric,numeric,text,text,uuid,uuid);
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
           OR coupon.starts_at > now() OR coupon.expires_at <= now()
           OR coupon.redemption_count >= coupon.max_redemptions
           OR (SELECT count(*) FROM public.coupon_redemptions WHERE coupon_id = p_coupon_id) >= coupon.max_redemptions
           OR (SELECT count(*) FROM public.coupon_redemptions
               WHERE coupon_id = p_coupon_id AND user_id = p_user) >= coupon.per_user_limit THEN
            RAISE EXCEPTION 'Coupon unavailable';
        END IF;
        discount_kind := coupon.discount_type;
        discount_value := coupon.discount_value;
    ELSIF p_offer_id IS NOT NULL THEN
        SELECT * INTO offer FROM public.admin_offers WHERE id = p_offer_id FOR UPDATE;
        IF NOT FOUND OR offer.user_id <> p_user OR offer.plan_id <> p_plan
           OR offer.offer_type <> 'plan_discount' OR offer.status <> 'active'
           OR offer.expires_at <= now() OR offer.revoked_at IS NOT NULL OR offer.redeemed_at IS NOT NULL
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

-- Record the dedup key, quota, raw hit and aggregates in one transaction.
CREATE OR REPLACE FUNCTION public.record_analytics_hit(
    p_user_id uuid, p_project_id uuid, p_month text, p_limit bigint,
    p_event_id text, p_enforce_limit boolean, p_hit jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    result jsonb;
    v public.visitors%ROWTYPE;
    sess public.sessions%ROWTYPE;
    views_delta integer := CASE WHEN p_hit->>'type' = 'pageview' THEN 1 ELSE 0 END;
    new_session boolean;
BEGIN
    result := public.consume_monthly_event_quota_v2(
        p_user_id, p_project_id, p_month, p_limit, p_event_id, p_enforce_limit);
    IF NOT (result->>'allowed')::boolean OR (result->>'duplicate')::boolean THEN
        RETURN result;
    END IF;
    IF p_hit->>'type' IS NULL OR p_hit->>'type' NOT IN ('pageview','event')
       OR nullif(p_hit->'visitor'->>'session_id','') IS NULL THEN
        RAISE EXCEPTION 'Invalid analytics hit';
    END IF;

    v := jsonb_populate_record(NULL::public.visitors, p_hit->'visitor');
    INSERT INTO public.visitors AS current_visitor (
        project_id,user_id,session_id,visitor_hash,ip_address,user_agent,country,country_name,
        country_code,region,city,device_type,browser,browser_version,os,operating_system,
        operating_system_version,language,page_url,referrer,last_seen,last_seen_at,is_active
    ) VALUES (
        p_project_id,p_user_id,v.session_id,v.visitor_hash,v.ip_address,v.user_agent,v.country,v.country_name,
        v.country_code,v.region,v.city,v.device_type,v.browser,v.browser_version,v.os,v.operating_system,
        v.operating_system_version,v.language,v.page_url,v.referrer,now(),now(),true
    ) ON CONFLICT (session_id) DO UPDATE SET
        last_seen=now(), last_seen_at=now(), is_active=true, ip_address=excluded.ip_address,
        page_url=excluded.page_url, referrer=excluded.referrer, user_agent=excluded.user_agent,
        country=excluded.country, country_name=excluded.country_name, country_code=excluded.country_code,
        city=excluded.city, region=excluded.region, device_type=excluded.device_type,
        browser=excluded.browser, browser_version=excluded.browser_version, os=excluded.os,
        operating_system=excluded.operating_system, operating_system_version=excluded.operating_system_version,
        language=excluded.language, visitor_hash=excluded.visitor_hash
    WHERE current_visitor.project_id=p_project_id RETURNING * INTO v;
    IF NOT FOUND THEN RAISE EXCEPTION 'Session scope mismatch'; END IF;

    INSERT INTO public.sessions AS s (
        project_id,visitor_id,session_id,ended_at,page_views,event_count,entry_page,exit_page,
        referrer,utm_source,utm_medium,utm_campaign,device_type,browser,operating_system,country_code
    ) VALUES (
        p_project_id,v.id,v.session_id,now(),views_delta,1-views_delta,p_hit->>'path',p_hit->>'path',
        v.referrer,p_hit->>'utmSource',p_hit->>'utmMedium',p_hit->>'utmCampaign',
        v.device_type,v.browser,v.operating_system,v.country_code
    ) ON CONFLICT (project_id,session_id) DO UPDATE SET
        last_activity_at=now(), ended_at=now(), exit_page=excluded.exit_page,
        duration_seconds=greatest(0,floor(extract(epoch FROM now()-s.started_at)))::integer,
        page_views=s.page_views+views_delta, event_count=s.event_count+1-views_delta
    RETURNING * INTO sess;
    new_session := sess.page_views + sess.event_count = 1;

    IF views_delta = 1 THEN
        INSERT INTO public.page_views(visitor_id,user_id,project_id,session_id,path,url,page_url,title,referrer)
        VALUES (v.id,p_user_id,p_project_id,sess.id,p_hit->>'path',v.page_url,v.page_url,p_hit->>'title',v.referrer);
    ELSE
        INSERT INTO public.events(project_id,visitor_id,session_id,event_name,event_category,page_path,properties)
        VALUES (p_project_id,v.id,sess.id,p_hit->>'eventName',p_hit->>'eventCategory',p_hit->>'path',p_hit->'properties');
    END IF;
    INSERT INTO public.analytics_daily AS d(project_id,date,visitors,sessions,page_views,events)
    VALUES (p_project_id,(now() AT TIME ZONE 'UTC')::date,new_session::integer,new_session::integer,views_delta,1-views_delta)
    ON CONFLICT (project_id,date) DO UPDATE SET
        page_views=d.page_views+views_delta,events=d.events+1-views_delta,
        visitors=d.visitors+excluded.visitors,sessions=d.sessions+excluded.sessions;
    INSERT INTO public.counters AS c(project_id,key,count) VALUES (p_project_id,'visits',1)
    ON CONFLICT (project_id,key) DO UPDATE SET count=c.count+1,updated_at=now();
    RETURN result || jsonb_build_object('visitor',to_jsonb(v)-'ip_address','new_session',new_session);
END;
$$;
REVOKE ALL ON FUNCTION public.record_analytics_hit(uuid,uuid,text,bigint,text,boolean,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_analytics_hit(uuid,uuid,text,bigint,text,boolean,jsonb) TO service_role;
