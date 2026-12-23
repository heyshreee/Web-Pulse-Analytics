# Daily Platform Monitoring — Midnight IST Cron Guide (Disabled by Default)

This document explains how the daily midnight IST (`00:00 Asia/Kolkata`) schedule works and how to keep it safe, secret-free, and within free-tier limits. **Nothing in this guide is active in production.**

## How the Timezone Works

Supabase `pg_cron` runs in **UTC**, not India Standard Time (`IST = UTC + 5:30`).

| UTC Trigger (`pg_cron`) | India Time (`Asia/Kolkata`) | Stored `check_date` |
| :--- | :--- | :--- |
| `2026-12-31 18:30:00 UTC` | `2027-01-01 00:00:00 IST` | `2027-01-01` |
| `2026-12-31 18:59:59 UTC` | `2027-01-01 00:29:59 IST` | Still pending (not overdue) |
| `2026-12-31 19:00:00 UTC` | `2027-01-01 00:30:00 IST` | Marked **overdue** if absent or unfinished |

Cron expression: **`30 18 * * *`**

## Security Rules (No Service Keys in Cron)

1. Expose `wp_platform` in Supabase PostgREST API settings (or deploy restricted wrappers) so the Edge Function can call `wp_platform.*` RPCs using a JWT signed for the `NOLOGIN NOINHERIT` role **`wp_platform_monitor`**, paired with a separate `WP_DAILY_SUPABASE_ANON_KEY` in the `apikey` header. Never put `SUPABASE_SERVICE_KEY` in Cron, Edge Function requests, or `status-web`.
2. For `status-web` (`daily-history.js`), configure `WP_DAILY_HISTORY_KEY` with a JWT signed for the read-only `NOLOGIN NOINHERIT` role **`wp_platform_reader`** (granted only `public.platform_daily_history`) and optionally `WP_DAILY_HISTORY_ANON_KEY` for `apikey`.
3. Store `platform_daily_project_url` and `platform_daily_invoke_token` inside **Supabase Vault** (`vault.decrypted_secrets`). Never put real secrets in SQL files, Git, or chat.
4. `platform_daily_invoke_token` is a dedicated, revocable random string (`32–128` characters, `[A-Za-z0-9_-]`) validated in constant time by the Edge Function.
5. Explicitly set `timeout_milliseconds := 55000` in `net.http_post` (the default `pg_net` timeout is only `5000 ms`, too short for retries).
6. Snap `scheduledAt` to `date_trunc('day', now() AT TIME ZONE 'UTC') + interval '18 hours 30 minutes'` so `pg_cron` jitter never shifts the daily slot.
7. Keep `WP_DAILY_ALLOW_LOOPBACK_MAIL` unset/`false` outside isolated local tests so mail cannot be redirected to `127.0.0.1`.
8. Remember: `cron.job_run_details` only shows whether SQL *queued* the HTTP request — durable truth lives in `public.platform_daily_runs` and `public.platform_daily_checks`.

## Pause, Resume & Quota Stops

- **Pause without losing data:** Set `active := false` on the Cron job and call `wp_platform.set_monitoring_enabled(false, 'paused_by_operator')`. All 90-day observations and unresolved alerts remain intact.
- **Resume:** Call `wp_platform.set_monitoring_enabled(true)` and re-enable the Cron job only after verifying free-tier headroom.
- **Automatic quota stop:** `wp_platform.check_run_allowance()` checks `platform_daily_config.max_monthly_runs` (default `35` vs `500,000` Free invocations) and stops if the limit would be exceeded.
- **Log cleanup:** The reference SQL in [platform_daily_cron.sql](../../supabase/platform_daily_cron.sql) includes a disabled-by-default weekly cleanup deleting `cron.job_run_details` and `net._http_response` rows older than 30 days.

## Restricted gateway deployment

For deployments without custom role JWTs, apply the Cloud gateway migration and keep the private schema outside PostgREST. Generate two independent random 32-byte values encoded as 64 hex characters. Provision only the SHA-256 digest of each UTF-8 string in `wp_platform.gateway_keys`, under `monitor` and `history` respectively.

Set `WP_DAILY_DB_SCHEMA=gateway` with the monitor key in `WP_DAILY_DB_TOKEN` on the Edge Function. Set `WP_DAILY_HISTORY_GATEWAY=true` with the history key in `WP_DAILY_HISTORY_KEY` on status-web. Both need a separate project anon key. Keep the invocation bearer separate in Vault and Edge secrets. The gateway checks the server credential on each request and allows only history or the daily run operations. It has no alert operations. Keep alerts off in this mode.

To revoke access, remove the corresponding digest and rotate the runtime secret before restoring the digest. Never log request headers. Pause the daily job before rotating the monitor key.
