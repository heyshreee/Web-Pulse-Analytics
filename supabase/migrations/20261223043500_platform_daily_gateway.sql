-- Cloud only. Restricted PostgREST adapters for hosts without custom role JWTs.
-- Provision separate random 256-bit credentials out of band. Store only their digests.
CREATE TABLE wp_platform.gateway_keys (
  scope text PRIMARY KEY CHECK (scope IN ('history', 'monitor')),
  digest bytea NOT NULL UNIQUE CHECK (octet_length(digest) = 32)
);
ALTER TABLE wp_platform.gateway_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wp_platform.gateway_keys FROM PUBLIC, anon, authenticated, service_role, wp_platform_monitor, wp_platform_reader;
CREATE POLICY owner_only ON wp_platform.gateway_keys FOR ALL TO CURRENT_USER USING (true) WITH CHECK (true);

CREATE FUNCTION public.platform_daily_gateway(p_action text, p_args jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  token text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-wp-daily-key';
BEGIN
  IF token IS NULL OR length(token) <> 64 OR NOT EXISTS (
    SELECT 1 FROM wp_platform.gateway_keys
    WHERE scope = CASE WHEN p_action = 'history' THEN 'history' ELSE 'monitor' END
      AND digest = sha256(convert_to(token, 'UTF8'))
  ) THEN
    RAISE SQLSTATE '42501' USING MESSAGE = 'Forbidden';
  END IF;

  -- Never accept caller-supplied clocks, retention, maintenance or alert operations.
  CASE p_action
    WHEN 'history' THEN RETURN public.platform_daily_history(90);
    WHEN 'check_run_allowance' THEN RETURN wp_platform.check_run_allowance();
    WHEN 'acquire_run' THEN RETURN wp_platform.acquire_run((p_args->>'p_scheduled_at')::timestamptz);
    WHEN 'record_observation' THEN RETURN to_jsonb(wp_platform.record_observation(
      (p_args->>'p_check_date')::date, (p_args->>'p_lease_token')::uuid,
      p_args->>'p_service_id', (p_args->>'p_observed_at')::timestamptz,
      p_args->>'p_outcome', p_args->>'p_reason_code', (p_args->>'p_http_code')::integer,
      (p_args->>'p_latency_ms')::integer, (p_args->>'p_attempt_count')::integer
    ));
    WHEN 'finish_run' THEN RETURN to_jsonb(wp_platform.finish_run(
      (p_args->>'p_check_date')::date, (p_args->>'p_lease_token')::uuid,
      p_args->>'p_state', p_args->>'p_summary_code'
    ));
    WHEN 'prune_expired' THEN RETURN wp_platform.prune_expired();
    ELSE RAISE SQLSTATE 'PT400';
  END CASE;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_daily_gateway(text, jsonb) FROM PUBLIC, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_daily_gateway(text, jsonb) TO anon;
