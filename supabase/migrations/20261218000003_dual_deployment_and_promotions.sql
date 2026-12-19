-- ============================================================================
-- WebPulse Analytics — Phase 3: Dual-Deployment Schema & Atomic Project RPCs
-- ============================================================================
-- Forward-only, additive migration:
--   1. Adds nullable `public.users.custom_limits` for optional Cloud overrides.
--   2. Adds concurrency-safe `public.create_project_with_quota` RPC using a
--      per-owner advisory lock inside a single transaction.
--   3. Adds deployment-aware `public.consume_monthly_event_quota_v2` and
--      `public.cleanup_expired_analytics_v2` RPCs.
--   4. Adds Cloud-only commercial tables (`coupons`, `admin_offers`,
--      `payment_orders`, `coupon_redemptions`), `payments` discount columns,
--      and `public.apply_captured_payment_v2`.
--   5. Enables strict RLS and revokes privileged RPC grants from client roles.
-- ============================================================================

-- 1. Optional per-user limit overrides (Cloud enterprise/custom agreements)
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS custom_limits jsonb;

-- 2. Concurrency-safe atomic project creation & initialization RPC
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
    WHERE u.id = p_user_id;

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

    IF p_enforce_quota THEN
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

        IF v_custom_limits IS NOT NULL AND (v_custom_limits ? 'projects') AND NULLIF(v_custom_limits->>'projects', '') IS NOT NULL THEN
            v_project_limit := (v_custom_limits->>'projects')::integer;
        ELSE
            SELECT pl.max_projects
            INTO v_project_limit
            FROM public.plans pl
            WHERE pl.id = v_normalized_plan;

            IF v_project_limit IS NULL AND v_normalized_plan <> 'enterprise' THEN
                v_project_limit := CASE v_normalized_plan
                    WHEN 'nano' THEN 1
                    WHEN 'lite' THEN 3
                    WHEN 'pro' THEN 10
                    WHEN 'max' THEN 25
                    ELSE 1
                END;
            END IF;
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
    END IF;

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
    VALUES (v_project.id, p_tracking_id, 'active', true, p_user_id)
    ON CONFLICT (tracking_id) DO NOTHING;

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

-- 3. Deployment-aware atomic monthly event quota RPC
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
    v_dedup_inserted integer := 0;
    v_total bigint := 0;
    v_new_total bigint := 0;
BEGIN
    PERFORM pg_advisory_xact_lock(pg_catalog.hashtext('quota:' || p_user_id::text || ':' || p_month));

    IF p_event_id IS NOT NULL AND length(trim(p_event_id)) > 0 THEN
        INSERT INTO public.ingested_events (project_id, event_id, month)
        VALUES (p_project_id, trim(p_event_id), p_month)
        ON CONFLICT (project_id, event_id) DO NOTHING;

        GET DIAGNOSTICS v_dedup_inserted = ROW_COUNT;
        IF v_dedup_inserted = 0 THEN
            SELECT COALESCE(SUM(u.views), 0)
            INTO v_total
            FROM public.usages u
            JOIN public.projects p ON p.id = u.project_id
            WHERE (p.user_id = p_user_id OR p.owner_id = p_user_id)
              AND u.month = p_month;

            RETURN jsonb_build_object(
                'allowed', true,
                'duplicate', true,
                'current_total', v_total,
                'limit', p_limit
            );
        END IF;
    END IF;

    SELECT COALESCE(SUM(u.views), 0)
    INTO v_total
    FROM public.usages u
    JOIN public.projects p ON p.id = u.project_id
    WHERE (p.user_id = p_user_id OR p.owner_id = p_user_id)
      AND u.month = p_month;

    IF p_enforce_limit AND p_limit IS NOT NULL AND v_total >= p_limit THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'duplicate', false,
            'current_total', v_total,
            'limit', p_limit
        );
    END IF;

    INSERT INTO public.usages (project_id, month, views, updated_at)
    VALUES (p_project_id, p_month, 1, pg_catalog.now())
    ON CONFLICT (project_id, month) WHERE project_id IS NOT NULL AND month IS NOT NULL
    DO UPDATE SET
        views = public.usages.views + 1,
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

-- 4. Deployment-aware UTC retention cleanup RPC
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
        SELECT
            p.id AS project_id,
            CASE
                WHEN p_enforce_plan_ceiling THEN
                    LEAST(
                        COALESCE(ps.retention_days, pl.retention_days, 7),
                        COALESCE(pl.retention_days, 7)
                    )
                ELSE
                    ps.retention_days
            END AS effective_retention_days
        FROM public.projects p
        LEFT JOIN public.users u ON p_enforce_plan_ceiling AND u.id = COALESCE(p.owner_id, p.user_id)
        LEFT JOIN public.plans pl ON p_enforce_plan_ceiling AND pl.id = COALESCE(
            CASE lower(u.plan)
                WHEN 'free' THEN 'nano'
                WHEN 'basic' THEN 'lite'
                WHEN 'business' THEN 'max'
                ELSE lower(u.plan)
            END,
            'nano'
        )
        LEFT JOIN public.project_settings ps ON ps.project_id = p.id
    LOOP
        IF v_rec.effective_retention_days IS NULL OR v_rec.effective_retention_days <= 0 THEN
            CONTINUE;
        END IF;

        v_cutoff := (p_now AT TIME ZONE 'UTC') - make_interval(days => GREATEST(v_rec.effective_retention_days, 1));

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

-- 5. Cloud-only commercial tables (coupons, admin_offers, payment_orders, coupon_redemptions)
CREATE TABLE IF NOT EXISTS public.coupons (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE,
    discount_type text NOT NULL CHECK (discount_type IN ('percentage', 'fixed_inr')),
    discount_value numeric NOT NULL CHECK (discount_value > 0),
    applicable_plans text[] NOT NULL DEFAULT ARRAY['lite', 'pro', 'max'],
    max_redemptions integer,
    redemption_count integer NOT NULL DEFAULT 0,
    per_user_limit integer NOT NULL DEFAULT 1,
    starts_at timestamptz,
    expires_at timestamptz,
    is_active boolean NOT NULL DEFAULT true,
    created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coupons FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Service role manages coupons" ON public.coupons;
CREATE POLICY "Service role manages coupons"
  ON public.coupons FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.admin_offers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    plan_id text NOT NULL,
    offer_type text NOT NULL CHECK (offer_type IN ('complimentary_upgrade', 'plan_discount')),
    discount_type text CHECK (discount_type IN ('percentage', 'fixed_inr')),
    discount_value numeric,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed', 'revoked', 'expired')),
    reason text,
    granted_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    expires_at timestamptz,
    redeemed_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_offers_user_status
  ON public.admin_offers(user_id, status);

ALTER TABLE public.admin_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_offers FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Service role manages admin offers" ON public.admin_offers;
CREATE POLICY "Service role manages admin offers"
  ON public.admin_offers FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.payment_orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    plan_id text NOT NULL,
    provider_order_id text NOT NULL UNIQUE,
    gross_amount numeric NOT NULL,
    discount_amount numeric NOT NULL DEFAULT 0,
    final_amount numeric NOT NULL,
    currency text NOT NULL DEFAULT 'INR',
    coupon_id uuid REFERENCES public.coupons(id) ON DELETE SET NULL,
    offer_id uuid REFERENCES public.admin_offers(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed', 'cancelled')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_user_status
  ON public.payment_orders(user_id, status);

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_orders FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Service role manages payment orders" ON public.payment_orders;
CREATE POLICY "Service role manages payment orders"
  ON public.payment_orders FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    coupon_id uuid NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
    discount_amount numeric NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon_user
  ON public.coupon_redemptions(coupon_id, user_id);

ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coupon_redemptions FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Service role manages coupon redemptions" ON public.coupon_redemptions;
CREATE POLICY "Service role manages coupon redemptions"
  ON public.coupon_redemptions FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS gross_amount numeric,
  ADD COLUMN IF NOT EXISTS discount_amount numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coupon_id uuid REFERENCES public.coupons(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS offer_id uuid REFERENCES public.admin_offers(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.apply_captured_payment_v2(
    p_user uuid,
    p_plan text,
    p_amount numeric,
    p_gross_amount numeric,
    p_discount_amount numeric,
    p_payment text,
    p_order text,
    p_coupon_id uuid DEFAULT NULL,
    p_offer_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_payment_id uuid;
BEGIN
    INSERT INTO public.payments (
        user_id,
        amount,
        gross_amount,
        discount_amount,
        currency,
        status,
        method,
        plan_id,
        provider_payment_id,
        provider_order_id,
        coupon_id,
        offer_id,
        metadata
    )
    VALUES (
        p_user,
        p_amount,
        COALESCE(p_gross_amount, p_amount),
        COALESCE(p_discount_amount, 0),
        'INR',
        'paid',
        'razorpay',
        p_plan,
        p_payment,
        p_order,
        p_coupon_id,
        p_offer_id,
        jsonb_build_object('plan', p_plan, 'order_id', p_order)
    )
    ON CONFLICT (provider_payment_id) DO NOTHING
    RETURNING id INTO v_payment_id;

    IF NOT FOUND THEN
        IF EXISTS (
            SELECT 1 FROM public.payments
            WHERE provider_payment_id = p_payment
              AND user_id = p_user
              AND plan_id = p_plan
              AND amount = p_amount
              AND currency = 'INR'
              AND provider_order_id = p_order
              AND status = 'paid'
        ) THEN
            RETURN false;
        END IF;
        RAISE EXCEPTION 'Payment conflict';
    END IF;

    UPDATE public.users SET plan = p_plan WHERE id = p_user;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Missing customer';
    END IF;

    UPDATE public.payment_orders
    SET status = 'paid', updated_at = pg_catalog.now()
    WHERE provider_order_id = p_order;

    IF p_coupon_id IS NOT NULL THEN
        INSERT INTO public.coupon_redemptions (coupon_id, user_id, payment_id, discount_amount)
        VALUES (p_coupon_id, p_user, v_payment_id, COALESCE(p_discount_amount, 0));

        UPDATE public.coupons
        SET redemption_count = redemption_count + 1, updated_at = pg_catalog.now()
        WHERE id = p_coupon_id;
    END IF;

    IF p_offer_id IS NOT NULL THEN
        UPDATE public.admin_offers
        SET status = 'redeemed', redeemed_at = pg_catalog.now()
        WHERE id = p_offer_id AND user_id = p_user AND status = 'active';
    END IF;

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_captured_payment_v2(uuid, text, numeric, numeric, numeric, text, text, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_captured_payment_v2(uuid, text, numeric, numeric, numeric, text, text, uuid, uuid)
  TO service_role;
