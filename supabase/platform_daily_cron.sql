-- DISABLED BY DEFAULT. DO NOT RUN AGAINST PRODUCTION WITHOUT SEPARATE APPROVAL.
-- Reference Supabase Cron (pg_cron + pg_net + Vault) setup for WebPulse daily monitoring.
--
-- Schedule: 30 18 * * * (UTC) = 00:00 IST (Asia/Kolkata, UTC+05:30) the next calendar day.
-- Example: 2026-12-31 18:30:00 UTC -> 2027-01-01 00:00:00 IST.
--
-- Prerequisites (never paste real values into git or chat):
--   1. Expose `wp_platform` in Supabase PostgREST API settings (or use a restricted wrapper)
--      so the Edge Function can invoke `wp_platform.*` RPCs using a JWT signed for the
--      NOLOGIN role `wp_platform_monitor` (NOT `service_role` or `SUPABASE_SERVICE_KEY`).
--   2. Create Vault secrets via Supabase Dashboard / SQL editor:
--        platform_daily_project_url   -> https://<project-ref>.supabase.co
--        platform_daily_invoke_token  -> random 40+ char revocable token (NOT SUPABASE_SERVICE_KEY)
--   3. Configure Edge Function secrets (keep WP_DAILY_MONITOR_ENABLED='false' initially):
--        SUPABASE_URL, WP_DAILY_SUPABASE_ANON_KEY, WP_DAILY_DB_TOKEN (wp_platform_monitor JWT),
--        WP_DAILY_INVOKE_TOKEN, RESEND_API_KEY (only when enabling alerts).
--   4. Confirm free-tier headroom and commercial terms before enabling.

/*
-- Step 1: Register job PAUSED (active = false)
-- Snaps scheduledAt to the canonical 18:30:00Z slot so pg_cron jitter never shifts the slot.
SELECT cron.schedule(
  'webpulse-platform-daily-check',
  '30 18 * * *',
  $$
  SELECT net.http_post(
    url := (
      SELECT decrypted_secret FROM vault.decrypted_secrets
      WHERE name = 'platform_daily_project_url'
    ) || '/functions/v1/platform-daily-monitor',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret FROM vault.decrypted_secrets
        WHERE name = 'platform_daily_invoke_token'
      )
    ),
    body := jsonb_build_object(
      'scheduledAt',
      to_char(
        date_trunc('day', now() AT TIME ZONE 'UTC') + interval '18 hours 30 minutes',
        'YYYY-MM-DD"T"HH24:MI:00"Z"'
      )
    ),
    timeout_milliseconds := 55000
  );
  $$
);

-- Immediately keep paused until separately approved:
SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'webpulse-platform-daily-check'),
  active := false
);

-- Step 2: Optional overdue marker at 00:30 IST (19:00 UTC) — PAUSED by default
SELECT cron.schedule(
  'webpulse-platform-mark-overdue',
  '0 19 * * *',
  $$
  SELECT wp_platform.mark_overdue(
    (date_trunc('day', now() AT TIME ZONE 'UTC') + interval '18 hours 30 minutes') AT TIME ZONE 'UTC',
    now()
  );
  $$
);

SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'webpulse-platform-mark-overdue'),
  active := false
);

-- Step 3: Bounded weekly cleanup for pg_cron & pg_net logs (keeps 30 days)
SELECT cron.schedule(
  'webpulse-platform-cron-log-cleanup',
  '0 19 * * 0',
  $$
  DELETE FROM cron.job_run_details WHERE end_time < now() - interval '30 days';
  DELETE FROM net._http_response WHERE created < now() - interval '30 days';
  $$
);

SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'webpulse-platform-cron-log-cleanup'),
  active := false
);
*/

-- Pause / disable at any time (preserves all observations and unresolved alerts):
-- SELECT cron.alter_job(
--   job_id := (SELECT jobid FROM cron.job WHERE jobname = 'webpulse-platform-daily-check'),
--   active := false
-- );
-- SELECT wp_platform.set_monitoring_enabled(false, 'paused_by_operator');

-- Remove schedule completely (never deletes monitoring tables or data):
-- SELECT cron.unschedule('webpulse-platform-daily-check');
-- SELECT cron.unschedule('webpulse-platform-cron-log-cleanup');
