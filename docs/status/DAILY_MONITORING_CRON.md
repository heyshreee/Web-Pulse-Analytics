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

1. Store `platform_daily_project_url` and `platform_daily_invoke_token` inside **Supabase Vault** (`vault.decrypted_secrets`). Never put `SUPABASE_SERVICE_KEY` or real secrets in SQL files, Git, or chat.
2. `platform_daily_invoke_token` is a dedicated, revocable random string (`32–128` characters, `[A-Za-z0-9_-]`) validated in constant time by the Edge Function.
3. Explicitly set `timeout_milliseconds := 55000` in `net.http_post` (the default `pg_net` timeout is only `5000 ms`, too short for retries).
4. Remember: `cron.job_run_details` only shows whether SQL *queued* the HTTP request — durable truth lives in `public.platform_daily_runs` and `public.platform_daily_checks`.

## Pause, Resume & Quota Stops

- **Pause without losing data:** Set `active := false` on the Cron job and call `wp_platform.set_monitoring_enabled(false, 'paused_by_operator')`. All 90-day observations and unresolved alerts remain intact.
- **Resume:** Call `wp_platform.set_monitoring_enabled(true)` and re-enable the Cron job only after verifying free-tier headroom.
- **Automatic quota stop:** `wp_platform.check_run_allowance()` checks `platform_daily_config.max_monthly_runs` (default `35` vs `500,000` Free invocations) and stops if the limit would be exceeded.
- **Log cleanup:** The reference SQL in [platform_daily_cron.sql](../../supabase/platform_daily_cron.sql) includes a disabled-by-default weekly cleanup deleting `cron.job_run_details` and `net._http_response` rows older than 30 days.
