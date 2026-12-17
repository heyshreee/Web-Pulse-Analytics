-- ============================================================================
-- WebPulse Analytics — Tracking ID Aliases, Regeneration & Migration Registry
-- ============================================================================
-- Adds `public.project_tracking_ids` to support:
--   1. Cryptographically strong 256-bit `trk_...` tracking IDs
--   2. Zero-downtime tracking ID regeneration with active legacy aliases
--   3. Explicit revocation of previous tracking IDs (never reusable)
--   4. Real telemetry timestamps (`last_event_at`) for migration detection
--   5. Atomic RPCs for race-free regeneration and revocation
--
-- Backward compatibility:
--   - Existing `public.projects.tracking_id` values are preserved unchanged.
--   - All existing rows are backfilled as active primary IDs.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.project_tracking_ids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  tracking_id text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'legacy', 'revoked')),
  is_primary boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_event_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_project_tracking_ids_project_status
  ON public.project_tracking_ids(project_id, status);

CREATE INDEX IF NOT EXISTS idx_project_tracking_ids_tracking_id
  ON public.project_tracking_ids(tracking_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_project_tracking_ids_one_primary
  ON public.project_tracking_ids(project_id)
  WHERE is_primary = true AND status = 'active';

-- Backfill all existing project tracking IDs safely without modifying values
INSERT INTO public.project_tracking_ids (
  project_id,
  tracking_id,
  status,
  is_primary,
  created_by,
  created_at
)
SELECT
  p.id,
  p.tracking_id,
  'active',
  true,
  p.user_id,
  COALESCE(p.created_at, now())
FROM public.projects p
WHERE p.tracking_id IS NOT NULL
  AND p.tracking_id <> ''
ON CONFLICT (tracking_id) DO NOTHING;

-- Enable Row Level Security
ALTER TABLE public.project_tracking_ids ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project owners and members can view tracking IDs" ON public.project_tracking_ids;
CREATE POLICY "Project owners and members can view tracking IDs"
  ON public.project_tracking_ids
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.projects p
      WHERE p.id = project_tracking_ids.project_id
        AND (
          p.user_id = (SELECT auth.uid())
          OR p.owner_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1
            FROM public.project_members pm
            WHERE pm.project_id = p.id
              AND pm.user_id = (SELECT auth.uid())
              AND pm.status = 'active'
          )
        )
    )
  );

-- Atomic tracking ID regeneration RPC
CREATE OR REPLACE FUNCTION public.regenerate_project_tracking_id(
  p_project_id uuid,
  p_new_tracking_id text,
  p_actor_id uuid,
  p_max_legacy integer DEFAULT 5
)
RETURNS TABLE (
  new_tracking_id text,
  previous_tracking_id text,
  legacy_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_tracking_id text;
  v_legacy_count integer;
BEGIN
  IF p_new_tracking_id IS NULL OR p_new_tracking_id !~ '^trk_[A-Za-z0-9_-]{6,64}$' THEN
    RAISE EXCEPTION 'INVALID_TRACKING_ID';
  END IF;

  -- Lock project row to prevent concurrent regeneration races
  SELECT p.tracking_id
  INTO v_prev_tracking_id
  FROM public.projects p
  WHERE p.id = p_project_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_legacy_count
  FROM public.project_tracking_ids pti
  WHERE pti.project_id = p_project_id
    AND pti.status = 'legacy';

  IF v_legacy_count >= COALESCE(p_max_legacy, 5) THEN
    RAISE EXCEPTION 'LEGACY_LIMIT_REACHED';
  END IF;

  -- Ensure previous primary ID is preserved as an active legacy alias
  IF v_prev_tracking_id IS NOT NULL AND v_prev_tracking_id <> '' THEN
    INSERT INTO public.project_tracking_ids (
      project_id,
      tracking_id,
      status,
      is_primary,
      created_by
    )
    VALUES (
      p_project_id,
      v_prev_tracking_id,
      'legacy',
      false,
      p_actor_id
    )
    ON CONFLICT (tracking_id) DO UPDATE
      SET status = CASE
                     WHEN public.project_tracking_ids.status = 'revoked' THEN 'revoked'
                     ELSE 'legacy'
                   END,
          is_primary = false;
  END IF;

  -- Demote any lingering active primary row
  UPDATE public.project_tracking_ids
  SET status = 'legacy',
      is_primary = false
  WHERE project_id = p_project_id
    AND is_primary = true
    AND status = 'active';

  -- Insert new primary tracking ID (fails on collision; revoked IDs remain unique)
  INSERT INTO public.project_tracking_ids (
    project_id,
    tracking_id,
    status,
    is_primary,
    created_by
  )
  VALUES (
    p_project_id,
    p_new_tracking_id,
    'active',
    true,
    p_actor_id
  );

  -- Update projects.tracking_id to the new primary ID
  UPDATE public.projects
  SET tracking_id = p_new_tracking_id
  WHERE id = p_project_id;

  RETURN QUERY
  SELECT
    p_new_tracking_id,
    v_prev_tracking_id,
    (v_legacy_count + CASE WHEN v_prev_tracking_id IS NOT NULL AND v_prev_tracking_id <> '' THEN 1 ELSE 0 END)::integer;
END;
$$;

-- Atomic legacy tracking ID revocation RPC
CREATE OR REPLACE FUNCTION public.revoke_project_tracking_id(
  p_project_id uuid,
  p_tracking_id text,
  p_actor_id uuid
)
RETURNS TABLE (
  revoked_tracking_id text,
  revoked_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_primary_tracking_id text;
  v_status text;
  v_revoked_at timestamptz;
BEGIN
  SELECT p.tracking_id
  INTO v_primary_tracking_id
  FROM public.projects p
  WHERE p.id = p_project_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND';
  END IF;

  IF v_primary_tracking_id = p_tracking_id THEN
    RAISE EXCEPTION 'CANNOT_REVOKE_PRIMARY';
  END IF;

  SELECT pti.status
  INTO v_status
  FROM public.project_tracking_ids pti
  WHERE pti.project_id = p_project_id
    AND pti.tracking_id = p_tracking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TRACKING_ID_NOT_FOUND';
  END IF;

  IF v_status = 'revoked' THEN
    RAISE EXCEPTION 'TRACKING_ID_ALREADY_REVOKED';
  END IF;

  UPDATE public.project_tracking_ids
  SET status = 'revoked',
      is_primary = false,
      revoked_at = now(),
      revoked_by = p_actor_id
  WHERE project_id = p_project_id
    AND tracking_id = p_tracking_id
    AND status = 'legacy'
  RETURNING public.project_tracking_ids.revoked_at
  INTO v_revoked_at;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CANNOT_REVOKE_PRIMARY';
  END IF;

  RETURN QUERY
  SELECT p_tracking_id, v_revoked_at;
END;
$$;

REVOKE ALL ON FUNCTION public.regenerate_project_tracking_id(uuid, text, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.regenerate_project_tracking_id(uuid, text, uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.revoke_project_tracking_id(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_project_tracking_id(uuid, text, uuid) TO service_role;
