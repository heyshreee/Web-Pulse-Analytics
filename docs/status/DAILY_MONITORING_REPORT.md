# Daily WebPulse Platform Monitoring — Implementation Report & Release Checklist

**OpenSpec Change:** `enable-daily-platform-monitoring`  
**Branch:** `codex/enable-daily-platform-monitoring`  
**Date:** 23 December 2026  
**Status:** **16 / 18 local tasks complete (2 reopened pending CI runtime binaries).** Disabled by default. **Zero production changes made.** Do **not** archive until blocked runtime checks pass.

> [!IMPORTANT]
> Nothing has been pushed, merged, deployed, activated, or emailed. Every feature flag (`WP_DAILY_MONITOR_ENABLED`, `WP_DAILY_ALERTS_ENABLED`, `WP_DAILY_HISTORY_ENABLED`, `platform_daily_config.enabled`, and all 6 `platform_daily_services.enabled` rows) defaults to **off**.

---

## 1. Plain-Language Guide to What Was Built

Think of this feature as a quiet **midnight notebook** for WebPulse's public health:

1. **Every night at 12:00 AM IST** (`30 18 * * *` UTC), Supabase Cron wakes up a small Edge Function. It does not need anyone to visit the website.
2. **It checks 6 approved public addresses** (`marketing`, `v1`, `v2`, `api`, `cdn`, and canonical `www.docs` — never arbitrary user URLs, never redirects, capped at 64 KiB and 5 s per try, up to 3 tries). Optional `database` and `authentication` checks exist behind a separate token flag.
3. **It saves one clean line per service per India day** into isolated database tables (`platform_daily_*`), keeping all customer status pages completely untouched.
4. **It keeps the last 90 India dates**, pruning day 91 while keeping any unresolved outage alerts open until a later passing check closes them.
5. **It shows a GitHub-style 90-day bar chart** on the status page with keyboard, mouse, and touch details, light/dark themes, IST timestamps, pass rate, coverage, and an honest note that once-daily checks can miss outages between midnights.
6. **It emails only the operator (`alerts@webpulseanalytics.tech`) via Resend** on the first confirmed failure and the first recovery after that failure — never spamming duplicates and never emailing customers.
7. **It protects your $0 budget:** hard monthly run caps, hard daily/monthly email caps, 5-minute read caching, and automatic pause/stop if free capacity is unavailable.

---

## 2. Phase-by-Phase Deliverables & Commits

| Phase | Commit | Key Files Added / Updated | Summary |
| :--- | :--- | :--- | :--- |
| **0. Feasibility & Audit** | `60fc005` | [DAILY_MONITORING_PHASE_0.md](DAILY_MONITORING_PHASE_0.md), `openspec/changes/enable-daily-platform-monitoring/*` | Mapped service IDs & customer tables; verified 31-day free-tier math for 6 & 8 services; caught `docs.` redirect and Vercel Hobby terms blocker. |
| **1. Storage & Leases** | `b83a01c` | [20261222100000_platform_daily_monitoring.sql](../../supabase/migrations/20261222100000_platform_daily_monitoring.sql), `supabase/development_full_schema.sql`, `shared/types/*`, [platform-daily-schema.mjs](../../scripts/acceptance/platform-daily-schema.mjs) | Isolated `platform_*` tables, `wp_platform` schema & `wp_platform_monitor` NOLOGIN role, RLS, IST date uniqueness, fenced run leases, day-91 pruning preserving unresolved alerts. |
| **2. Edge Function Checks** | `9d76da7` | [core.ts](../../supabase/functions/platform-daily-monitor/core.ts), [index.ts](../../supabase/functions/platform-daily-monitor/index.ts), [email.ts](../../supabase/functions/platform-daily-monitor/email.ts), [platform-daily-probe.test.mjs](../../scripts/acceptance/platform-daily-probe.test.mjs) | Fixed targets, constant-time bearer auth, user-URL rejection, concurrency ≤ 4, 3 attempts, 5 s timeout, byte cap, observer-fault separation. |
| **3. Midnight IST Schedule** | `c9f85c3` | [20261222100100_platform_daily_scheduler.sql](../../supabase/migrations/20261222100100_platform_daily_scheduler.sql), [platform_daily_cron.sql](../../supabase/platform_daily_cron.sql), [DAILY_MONITORING_CRON.md](DAILY_MONITORING_CRON.md) | Disabled-by-default `pg_cron`/`pg_net` reference (`30 18 * * *` UTC, Vault secrets, `55000 ms` timeout), `00:30 IST` overdue boundary, owner-only pause/resume, monthly run cap, 30-day log cleanup SQL. |
| **4. Daily History Read API** | `f7349fb` | [20261222100200_platform_daily_history.sql](../../supabase/migrations/20261222100200_platform_daily_history.sql), [daily-history.js](../../packages/status-web/src/daily-history.js), [daily-history.test.js](../../packages/status-web/tests/daily-history.test.js) | Exact 90 IST dates oldest-first, raw/adjusted/coverage math matching spec (`9/10`, `10/12`, `2` gaps, `78` earlier unobserved), zero-denominator `null`, 5-min cached server reader with graceful fallback. |
| **5. Operator Alerts** | `6af32c1` | [20261222100300_platform_daily_alert_dispatch.sql](../../supabase/migrations/20261222100300_platform_daily_alert_dispatch.sql), [platform-daily-email.test.mjs](../../scripts/acceptance/platform-daily-email.test.mjs) | Outbox lease expiry → `review` (never auto-resend), 4-attempt cap, daily/monthly email quota stops, owner-only `reconcile_operator_alert`, tested against real loopback HTTP email sink. |
| **6. 90-Day Chart UI** | `6d03dbe` | [render.js](../../packages/status-web/src/render.js), [style.css](../../packages/status-web/src/style.css), [browser.js](../../packages/status-web/src/browser.js), [daily-chart.test.js](../../packages/status-web/tests/daily-chart.test.js) | Accessible 90-button strip, keyboard/pointer/touch `<output>` detail panel, color-blind-safe patterns, light/dark themes, mobile scroll layout, explicit daily cadence notice, signed-outage precedence preserved. |
| **7. 91-Day Flow & Gates** | `9fccc1a` | `tasks.md` (evidence recorded from full simulation + repo checks) | End-to-end 91-day PGlite + loopback sink + HTML test (`270` bars, `2` emails, `1` overdue, `1` maintenance excluded from adjusted rate) plus all workspace lint/typecheck/test/build gates green. |
| **8. Rollback & Checklist** | *(this commit)* | [DAILY_MONITORING_REPORT.md](DAILY_MONITORING_REPORT.md), `tasks.md` | Rollback drill verified (`266` rows preserved, existing status page intact), release checklist & blockers documented, strict OpenSpec validation passed. |

---

## 3. Local Verification Results

| Check | Result | Notes |
| :--- | :--- | :--- |
| `node scripts/verify-workspace.js` | **PASS** | 10 workspaces, `VERSION=1.0.0`, tracker isolation, 33 root scripts |
| `node scripts/check-env.js --mode=example` | **PASS** | 49 documented variable names verified |
| `npm run check:syntax` | **PASS** | 103 server files |
| `npm run check:migrations` | **PASS** | 50 migration files validated (static checks) |
| `@webpulse/types` (`lint`, `typecheck`, `test`) | **PASS** | 6/6 tests passed (includes `platform_*` isolation test) |
| `@webpulse/status-web` (`lint`, `typecheck`, `test`, `build`) | **PASS** | 12/12 tests passed; ESLint, `tsc --noEmit`, and build clean |
| `@webpulse/tracker` (`build`) | **PASS** | `tracker.js` (21,972 B), `tracker.min.js` (9,397 B) |
| `platform-daily-probe.test.mjs` + `platform-daily-email.test.mjs` | **PASS** | 7/7 tests passed on Node 24 |
| PGlite PostgreSQL WASM (fresh Cloud, upgrade Cloud, Community) | **PASS** | Verified RLS, grants, IST rollover, leases/fencing, uniqueness, overdue boundary, quota stops, `9/10` spec math, outbox `review`, day-91 pruning, recovery, customer data untouched |
| 91-day E2E simulation + rollback drill | **PASS** | 270 accessible bars, exactly 2 emails (`failure` + `recovery`) at loopback sink, disabling history & monitoring left existing page intact and preserved all 266 DB rows |
| `openspec validate enable-daily-platform-monitoring --strict` | **PASS** | `valid: true`, `0` issues |

### Honest Local Limitations & Final Pre-Release Review Findings

**Issues found and fixed during final pre-release review (forward migration `20261222100400_platform_daily_review_fixes.sql` + Edge Function + UI):**
1. **PostgREST `apikey` vs JWT & schema contract:** Updated `index.ts` and `daily-history.js` to accept a separate `apikey` (`WP_DAILY_SUPABASE_ANON_KEY` / `WP_DAILY_HISTORY_ANON_KEY`) from the scoped role JWT, and added the `wp_platform_reader` `NOLOGIN NOINHERIT` role granted *only* `public.platform_daily_history`.
2. **Missing `finish_run('failed')` recovery & missing `prune_expired`:** Wrapped the Edge Function probe/write loop in `try/catch` so failed runs release their lease cleanly as `failed`/`run_error`, and invoked `prune_expired` (90-day retention) after each completed run.
3. **Email retry quota accounting bug:** Added `last_attempt_at` to `platform_alert_outbox` and updated `take_operator_alert` to count `coalesce(last_attempt_at, created_at)` so retried alerts sent today count against today's Resend daily limit.
4. **Input & mail origin hardening:** Switched request size guard in `index.ts` to exact UTF-8 byte length (`TextEncoder`), required `application/json` for non-empty bodies, and gated loopback mail origins behind `WP_DAILY_ALLOW_LOOPBACK_MAIL === 'true'`.
5. **Cron jitter snap:** Snapped `scheduledAt` in `supabase/platform_daily_cron.sql` to canonical `18:30:00Z` and added a paused `0 19 * * *` (`00:30 IST`) `mark_overdue` reference job.
6. **320px mobile layout bugs (caught via `agent-browser` screenshots):** Stacked `#daily-history > .row` vertically on `<= 800px` so the heading no longer squeezes beside timestamps, and auto-aligned horizontally scrolling `.daily-strip` elements to the right so mobile visitors immediately see today and recent checks.

**Verified via real `agent-browser` + Chrome across all 7 widths:**
- `320`, `375`, `390`, `768`, `1024`, `1280`, `1440` px: `270` bars (`3` services × `90`), zero horizontal page overflow, zero console/page errors.
- Interactions verified: keyboard focus (`Failed · 90 ms`), pointer hover (`Missing sample`), click/touch (`Passed · 96 ms`), theme toggle (`dark` → `light`).
- Outage fallback (`Signed Outage Active` + `Daily history unavailable`) and disabled mode (`4` components, zero `#daily-history`) both passed.
- Screenshots inspected visually at `1280px` (dark & light) and `320px` (before & after fix).

**Remaining Environment Blockers (Not Executable on This Host — Reopened Tasks `1.2` and `2.1`):**
- **Multi-connection PostgreSQL 17 integration test (`1.2`):** `initdb`/`pg_ctl`/`psql` and `docker` are absent on this Windows host, so SQL ran on single-session PGlite WASM (`--liftoff-only` passed full 91-day E2E + review-fix tests). Run `scripts/test-phase35-postgres.mjs` in CI (`postgres:17`) to verify true two-connection concurrent lock blocking.
- **Real Deno Edge Function + PostgREST gateway check (`2.1`):** `deno`, `supabase`, and `postgrest` CLIs are absent on this host. Verify `supabase/functions/platform-daily-monitor/index.ts` under real Deno + local PostgREST with `wp_platform` exposed and scoped JWTs (`wp_platform_monitor` / `wp_platform_reader`) before any rollout or archive.

---

## 4. Production Readiness Checklist (Do Not Enable Until All Checked)

### Backups & Recovery
- [ ] Take and verify a restorable backup of hosted Supabase project `brjltpxgthgjiaufycvc` before applying migrations `20261222100000`–`20261222100300`.
- [ ] Confirm rollback steps work without deleting data: disable Cron job (`active := false`), call `wp_platform.set_monitoring_enabled(false)`, unset `WP_DAILY_HISTORY_ENABLED`, retain all `platform_daily_*` rows.

### Free-Plan Eligibility & Headroom (**Unresolved Blockers**)
- [ ] **Vercel Hobby commercial terms:** Vercel Hobby forbids commercial use. Confirm whether WebPulse's Vercel account is Pro or eligible for Hobby before relying on it for `status.webpulseanalytics.tech`.
- [ ] **Supabase DB headroom:** Verify live DB size on `brjltpxgthgjiaufycvc` leaves comfortable margin under the `500 MB` Free cap (daily monitoring adds `~2–5 MB`).
- [ ] **Supabase Edge Functions & egress headroom:** Verify monthly invocations (`500,000` Free cap) and egress (`5 GB` uncached + `5 GB` cached Free cap).
- [ ] **Supabase 7-day inactivity pause:** Confirm project plan/activity prevents automatic pausing, which would silently stop `pg_cron`.
- [ ] **Supabase 1-day log retention:** Confirm operators inspect `public.platform_daily_runs` and `public.platform_alert_outbox`, not dashboard logs alone.
- [ ] **Resend shared quota & DNS:** Confirm live monthly/daily usage (shared with auth/contact emails against `3,000/mo` and `100/day`) and verify DNS records for `noreply@webpulseanalytics.tech` and inbox delivery for `alerts@webpulseanalytics.tech`.

### Schedule, Secrets & PostgREST Exposure
- [ ] Create Vault secrets `platform_daily_project_url` and `platform_daily_invoke_token` (32–128 char random revocable secret — **never** `SUPABASE_SERVICE_KEY`).
- [ ] Expose `wp_platform` schema only to the restricted `wp_platform_monitor` JWT role (or deploy dedicated least-privilege RPC wrappers) before enabling the Edge Function.
- [ ] Confirm `pg_cron` uses **`30 18 * * *`** (UTC) = **`00:00 IST`** and `net.http_post` sets **`timeout_milliseconds := 55000`**.
- [ ] Enable the weekly bounded cleanup job for `cron.job_run_details` and `net._http_response` (30-day retention).
- [ ] Enable optional `database` and `authentication` targets **only** after `WP_PLATFORM_DIAGNOSTICS=true`, `WP_PLATFORM_DIAGNOSTIC_TOKEN`, and read-only `WP_PLATFORM_READ_KEY` are separately approved and tested.

### Controlled Email Verification & Monitoring Limitations
- [ ] Run one controlled dry-run (`{ "dryRun": true }`) and one controlled test alert to `alerts@webpulseanalytics.tech`; confirm no customer email is ever sent.
- [ ] Acknowledge the **self-monitoring blind spot**: Supabase Cron + Edge Functions cannot report a complete Supabase outage. Keep independent off-platform status reporting intact and keep the daily-cadence notice visible on the status page.
- [ ] Obtain separate owner approvals before pushing, opening a PR (`development` → `main`), applying migrations, deploying Edge Functions, or enabling each feature flag individually.
