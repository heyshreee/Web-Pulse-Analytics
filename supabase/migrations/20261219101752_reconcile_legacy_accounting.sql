-- Cloud only. Rehearse on a restored backup and run in one transaction.
-- Older databases recorded the migrations without the bootstrap's compatibility
-- columns. CREATE FUNCTION can succeed even when its first call will fail.
DO $repair$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);

  ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS allowed_origins_limit integer;
  UPDATE public.plans SET allowed_origins_limit = allowed_origins
    WHERE allowed_origins_limit IS NULL;
  ALTER TABLE public.plans ALTER COLUMN allowed_origins_limit SET DEFAULT 3,
    ALTER COLUMN allowed_origins_limit SET NOT NULL;
  ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS is_public_shared boolean NOT NULL DEFAULT false;

  -- Early Cloud installations also predate the optional Alpha usage ledger.
  IF to_regclass('public.alpha_feature_usage') IS NULL THEN
    CREATE TABLE public.alpha_feature_usage (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      feature_key text NOT NULL,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_alpha_feature_usage_user_time ON public.alpha_feature_usage(user_id, created_at DESC);
    ALTER TABLE public.alpha_feature_usage ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.alpha_feature_usage FROM PUBLIC, anon, authenticated;
    CREATE POLICY "Users can view own alpha usage" ON public.alpha_feature_usage
      FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
    GRANT SELECT, INSERT ON public.alpha_feature_usage TO service_role;
  END IF;

  ALTER TABLE public.usages
    ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS count bigint,
    ADD COLUMN IF NOT EXISTS period text;

  -- Preserve every original duplicate (including the survivor) for recovery.
  -- Only legacy installations with duplicate buckets need this owner-only archive.
  IF EXISTS (SELECT FROM public.usages WHERE project_id IS NOT NULL AND month IS NOT NULL
             GROUP BY project_id, month HAVING count(*) > 1) THEN
    CREATE TABLE public.usage_merge_history (
      id uuid PRIMARY KEY,
      project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
      month text NOT NULL,
      original_row jsonb NOT NULL
    );
    ALTER TABLE public.usage_merge_history ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.usage_merge_history FROM PUBLIC, anon, authenticated, service_role;
    CREATE POLICY deny_client_access ON public.usage_merge_history
      FOR ALL TO PUBLIC USING (false) WITH CHECK (false);

    INSERT INTO public.usage_merge_history
      SELECT u.id, u.project_id, u.month, to_jsonb(u)
      FROM public.usages u JOIN (
        SELECT project_id, month FROM public.usages
        GROUP BY project_id, month HAVING count(*) > 1
      ) d USING (project_id, month);

    -- Keep the oldest ID and the sum used by the quota RPC. Overflow aborts
    -- the entire repair. Never combine different projects or months.
    WITH buckets AS (
      SELECT project_id, month, (array_agg(id ORDER BY created_at, id))[1] AS keep_id,
             sum(coalesce(views, 0))::bigint AS total
      FROM public.usages WHERE project_id IS NOT NULL AND month IS NOT NULL
      GROUP BY project_id, month HAVING count(*) > 1
    ), merged AS (
      UPDATE public.usages u SET views = b.total, count = b.total
      FROM buckets b WHERE u.id = b.keep_id
      RETURNING u.project_id, u.month, u.id
    )
    DELETE FROM public.usages u USING merged m
      WHERE u.project_id = m.project_id AND u.month = m.month AND u.id <> m.id;
  END IF;

  UPDATE public.usages u SET user_id = coalesce(u.user_id, p.owner_id, p.user_id),
    count = coalesce(u.count, u.views, 0), period = coalesce(u.period, u.month)
    FROM public.projects p WHERE u.project_id = p.id
      AND (u.user_id IS NULL OR u.count IS NULL OR u.period IS NULL);
  UPDATE public.usages SET views = 0 WHERE views IS NULL;
  ALTER TABLE public.usages ALTER COLUMN views SET DEFAULT 0, ALTER COLUMN views SET NOT NULL,
    ALTER COLUMN count SET DEFAULT 0, ALTER COLUMN count SET NOT NULL,
    ALTER COLUMN period SET DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'),
    ALTER COLUMN period SET NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_usages_project_month_unique
    ON public.usages(project_id, month) WHERE project_id IS NOT NULL AND month IS NOT NULL;

  ALTER TABLE public.counters ADD COLUMN IF NOT EXISTS key text NOT NULL DEFAULT 'visits';
  UPDATE public.counters SET count = 0 WHERE count IS NULL;
  ALTER TABLE public.counters ALTER COLUMN count SET DEFAULT 0, ALTER COLUMN count SET NOT NULL;
  -- Unexpected duplicate counters require review, never guess their total.
  CREATE UNIQUE INDEX IF NOT EXISTS counters_project_id_key_key ON public.counters(project_id, key);
END
$repair$;

NOTIFY pgrst, 'reload schema';
