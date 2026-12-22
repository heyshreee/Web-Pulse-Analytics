# Daily WebPulse Platform Monitoring — Phase 0 Feasibility & Reuse Audit

**Date:** 22 December 2026  
**OpenSpec Change:** `enable-daily-platform-monitoring` (Phase 0 only — local audit, zero production changes)  
**Cost Target:** $0 additional monthly spend (free tiers only, no DigitalOcean, no paid infrastructure)

> [!IMPORTANT]
> **Summary verdict:** Technically **feasible** inside free quotas for 6–8 daily checks per day, **but NOT yet approved for production activation**. Several account-level limits (live Supabase usage, Vercel Hobby commercial-use terms, Resend shared quota and domain verification, and Supabase's inability to report its own outage) remain **activation blockers** and must be verified separately before turning anything on.

---

## Plain-Language Overview

Right now, `status.webpulseanalytics.tech` only checks WebPulse when someone opens the page. It checks 4 public addresses on demand and keeps no daily history.

This plan proposes a lightweight nightly check using **Supabase Cron** and a **Supabase Edge Function** that runs **once every day at 12:00 AM IST** (`18:30 UTC` the previous evening), saves one result per service in the database, displays a **GitHub-style 90-day bar chart**, and sends an email via **Resend** only when a service first fails or later recovers.

**What a once-daily check can and cannot do:**
- **Can do:** Keep a quiet-day record for 90 days, show which days were checked vs missed, and alert the operator on midnight failures/recoveries.
- **Cannot do:** Detect short outages between midnight checks, measure outage duration/uptime percentage accurately, or report a complete Supabase outage (because Supabase runs the check itself).

---

## 1. Repository Audit & Reuse Map (Task 0.1)

### 1.1 Existing Service IDs & Safe Public Targets

Existing code defines two different service lists:

| Location | Count | Service IDs | Notes |
| :--- | :---: | :--- | :--- |
| [public-checks.js](../../packages/status-web/src/public-checks.js#L3-L8) | 4 | `marketing`, `v1`, `v2`, `api` | On-demand Vercel Functions check (4.5 s timeout, 64 KiB cap, 60 s memory cache, `redirect: 'manual'`, no credentials) |
| [observer.js](../../packages/status-worker/src/platform/observer.js#L9-L18) | 8 | `marketing`, `v1`, `v2`, `api`, `authentication`, `ingestion`, `database`, `billing` | Persistent off-platform worker model requiring `WP_PLATFORM_DIAGNOSTIC_TOKEN` and a local SQLite probe sink |

Also checked:
- [render.js](../../packages/status-web/src/render.js#L170-L175) currently maps icons/hostnames for only the 4 IDs (`marketing`, `v1`, `v2`, `api`). New daily services will need entries added in Phase 6.
- [domains.js](../../shared/constants/src/domains.js#L8-L16) defines `CANONICAL_DOMAINS` including `MARKETING_WWW`, `APP_V1`, `APP_V2_BETA`, `API`, and `CDN_TRACKER_URL`.
- [MarketingFooter.jsx](../../packages/marketing/src/components/marketing/MarketingFooter.jsx#L22) already links to `https://status.webpulseanalytics.tech/`.

#### Safe Target Matrix for Daily Checks

| Service ID | Proposed Target URL | Measured Local Artifact Size | Expected Match / Verification | Safe for Unauthenticated Daily Check? |
| :--- | :--- | ---: | :--- | :--- |
| `marketing` | `https://www.webpulseanalytics.tech/` | 3,181 B (`index.html`) | HTTP 200, `<title>WebPulse Analytics - Understand your traffic, not your users</title>`, `<div id="root">` | **Yes** — reuse from `public-checks.js` |
| `v1` | `https://app.webpulseanalytics.tech/` | 3,453 B (`index.html`) | HTTP 200, `<title>WebPulse — Real-time web analytics</title>`, `<div id="root">` | **Yes** — reuse from `public-checks.js` |
| `v2` | `https://beta.webpulseanalytics.tech/` | 5,735 B (`index.html`) | HTTP 200, `<title>WebPulse (Beta) — Real-time web analytics</title>`, `<div id="root">` | **Yes** — reuse from `public-checks.js` |
| `api` | `https://api.webpulseanalytics.tech/health` | ~110 B JSON | HTTP 200, JSON `status === "ok"` ([ApiResponse.js](../../packages/server/src/utils/ApiResponse.js#L25-L31)) | **Yes** — reuse from `public-checks.js` |
| `cdn` | `https://cdn.webpulseanalytics.tech/tracker.js` | 21,972 B (`dist/tracker.js`) | HTTP 200, JavaScript `Content-Type`, contains `tracker` (mirrors [health-check.js](../../scripts/health-check.js#L118-L132)) | **Yes** — fits within 64 KiB cap (note: `tracker.min.js` is 9,397 B) |
| `docs` | `https://www.docs.webpulseanalytics.tech/` | 3,181 B (`index.html`) | HTTP 200, marketing SPA shell marker | **Yes, canonical URL only** — `docs.webpulseanalytics.tech/` redirects (`permanent: false`) to `www.docs.webpulseanalytics.tech/` per [marketing/vercel.json](../../packages/marketing/vercel.json#L42-L54). With `redirect: 'manual'`, probing the bare host would fail. |
| `database` | `https://api.webpulseanalytics.tech/health/ready` (`database`) | ~120 B JSON | HTTP 200/503 with `database: "ok" \| "failed"` ([diagnostics.js](../../packages/server/src/routes/diagnostics.js#L65-L95)) | **Conditional** — requires `WP_PLATFORM_DIAGNOSTICS=true`, `WP_PLATFORM_DIAGNOSTIC_TOKEN`, and dedicated read-only `WP_PLATFORM_READ_KEY` (never `SUPABASE_SERVICE_KEY`). Verify separately before enabling. |
| `authentication` | `https://api.webpulseanalytics.tech/health/ready` (`authentication`) | ~120 B JSON | Same `/health/ready` response (`user_sessions` HEAD check) | **Conditional** — same prerequisite as `database`. Does **not** test real login or mutate sessions. |
| `ingestion` | Not recommended for daily public check | — | `/health/ready` checks only pure `isValidTrackingId` + `classifyHit` logic (no durable DB write) | **Defer** — avoid implying durable ingestion verification without an isolated sink. |
| `billing` | Not recommended for daily public check | — | `/health/ready` checks config flags + handler function reference while billing is on hold | **Defer** — never initiate transactions or webhooks. |

**Recommendation:** Start with **6 safe unauthenticated targets** (`marketing`, `v1`, `v2`, `api`, `cdn`, `docs`). Support up to **8 targets** (`+ database`, `+ authentication`) only after restricted diagnostics credentials are separately verified and approved.

---

### 1.2 Existing Database Tables & Reuse Decisions

All 15 existing `public.status_*` tables (from `supabase/migrations/20261222*.sql`) belong to **multi-tenant customer status pages** and are structurally incompatible with WebPulse's own daily platform checks:

| Existing Object | Key Constraint Found | Reuse Decision |
| :--- | :--- | :--- |
| `public.status_pages` ([20261222060000](../../supabase/migrations/20261222060000_status_pages.sql#L2-L14)) | Requires Cloud `organization_id`; `slug` CHECK **explicitly forbids** `'webpulse'`, `'platform'`, `'api'`, `'status'`, `'www'`, `'app'`, `'beta'`, `'cdn'`, `'docs'`, `'admin'`, `'p'`; `status_access()` requires `custom_limits.features.status_pages = true`. | **Do not reuse table.** Keep customer pages strictly isolated from platform status. |
| `public.status_components` ([20261222060000](../../supabase/migrations/20261222060000_status_pages.sql#L18-L25)) | Scoped to `status_pages(id)`. | **Do not reuse table.** |
| `public.status_monitors` ([20261222060100](../../supabase/migrations/20261222060100_status_monitors.sql#L2-L16)) | `interval_seconds IN (30, 60, 300)` — cannot represent a daily (`86400 s`) cadence. Also requires DNS TXT `challenge` / `verified_until`. | **Do not reuse table.** |
| `public.status_jobs` ([20261222070000](../../supabase/migrations/20261222070000_status_worker.sql#L26-L41)) | Tied to `status_monitors`, `organizations`, and `wp_status_worker` NOLOGIN role. | **Do not reuse table.** |
| `public.status_checks` ([20261222070000](../../supabase/migrations/20261222070000_status_worker.sql#L45-L59)) | `interval_seconds IN (30, 60, 300)`; `BEFORE INSERT` trigger `wp_status.classify()` requires `failure_threshold >= 2` and opens customer `status_incidents`. | **Do not reuse table.** |
| `public.status_hourly_aggregates`, `public.status_daily_aggregates` ([20261222070400](../../supabase/migrations/20261222070400_status_aggregates.sql#L1-L22)) | Buckets by **`date_trunc('day', part, 'UTC')`** — incompatible with **IST (`Asia/Kolkata`)** calendar days (`18:30 UTC` = next day in India). | **Do not reuse tables.** |
| `public.status_incidents`, `status_incident_updates`, `status_maintenance`, `*_components` ([20261222060200](../../supabase/migrations/20261222060200_status_operations.sql)) | Tied to `status_pages(id)`. | **Do not reuse tables.** (Phase 1 can add a lightweight platform maintenance flag/window if needed.) |
| `public.status_subscribers`, `public.status_notifications` ([20261222090000](../../supabase/migrations/20261222090000_status_delivery.sql#L17-L56)) | `page_id` FK to `status_pages`; encrypted subscriber `envelope` using `WP_STATUS_CONTACT_KEY`; `wp_status.enqueue()` only triggers for published customer pages with `subscriptions = true`. | **Do not reuse tables directly.** **Reuse the design pattern** in new isolated platform tables: transactional outbox, `UNIQUE(service, transition, recipient, channel)`, `sending` lease expiring to `review` (never auto-resend uncertain sends), bounded retries. |
| `public.status_domains` ([20261222090500](../../supabase/migrations/20261222090500_status_domains.sql)) | Custom hostnames for customer status pages. | **Do not reuse.** |
| `supabase/functions/` | Directory does not exist yet (`Test-Path` → `False`). | **Create new** in Phase 2 (`supabase/functions/`). |
| `supabase/config.toml` ([config.toml](../../supabase/config.toml)) | Local PostgreSQL 17, API 54321, DB 54322, Inbucket 54324; no `[functions]` or cron config yet. | **Extend in Phase 2/3** with local Edge Function config and disabled-by-default cron SQL. |

**Phase 1 schema direction (to be designed in Phase 1):** Add isolated, forward-only tables (e.g., `platform_daily_checks`, `platform_daily_runs`, `platform_alert_state`, `platform_alert_outbox`) with RLS enabled, explicit grants, zero public writes, `Asia/Kolkata` date uniqueness `(service_id, check_date)`, `SECURITY DEFINER SET search_path = ''`, and no foreign keys into customer `status_pages`.

---

### 1.3 Signed Feed, Renderer & Delivery Queue Audit

| Existing Module | Current Behavior | Reuse Decision |
| :--- | :--- | :--- |
| [platform.js](../../packages/status-web/src/platform.js#L47-L133) | Ed25519 signature verification (`hostedReader` / `platformReader`), monotonic `revision` + `observedAt`, **stale after 180,000 ms (3 minutes)**, retains last verified outage on failed refresh. | **Keep completely independent.** Daily Supabase samples must never overwrite signed snapshots, incidents, or staleness state. |
| [journal.js](../../packages/status-worker/src/platform/journal.js#L165-L266) | Persistent SQLite store, UTC day buckets, Ed25519 signing, 90-day slice, 5 s flush loop. | **Do not run in Functions or Supabase.** Keep for independent off-platform observer deployments. |
| [status-web/api/index.js](../../packages/status-web/api/index.js#L1-L31) | Vercel Functions handler choosing `hostedReader` (if `WP_SNAPSHOT_ORIGIN`/`WP_VERIFY_KEY_PEM` set) or `publicChecks()` fallback. | **Reuse route shell**; add a separate bounded, cached server-side read for the daily history series in Phase 4. |
| [status-web/src/render.js](../../packages/status-web/src/render.js#L54-L104) | Has `availability(history, days)` for customer pages, currently hidden on `snapshotOnly` (line 148). **Defects noted for Phase 6:** uses UTC dates; bars have `aria-hidden="true"` (not accessible); labels show "Raw uptime"/"Adjusted uptime" instead of daily sample rate & coverage; left axis prints **`values.at(-1).date`** (today) instead of **`values[0].date`** (oldest date). | **Reuse CSS/shell/escaping**; build a dedicated accessible IST 90-day daily-sample chart in Phase 6 without touching customer history rendering. |
| [email.service.js](../../packages/server/src/services/email.service.js#L1-L15) | Uses Node `resend` SDK and `RESEND_API_KEY` / `RESEND_FROM_EMAIL` (fallback `onboarding@resend.dev`) for user auth, contact, and receipt emails. | **Do not import into Edge Functions.** |
| [status-worker/src/delivery/main.js](../../packages/status-worker/src/delivery/main.js#L43-L85) | Clean `fetch()` Resend adapter: `POST https://api.resend.com/emails`, `Idempotency-Key`, `redirect: 'error'`, `credentials: 'omit'`, 5 s timeout, checks receipt `data?.id` (`accepted` vs `uncertain`), maps `429` → `temporary`, `400/401/403/422` → `rejected`. | **Reuse adapter logic** inside the daily Edge Function (no `pg` Pool or persistent loop), hardcoding `from: noreply@webpulseanalytics.tech` and `to: alerts@webpulseanalytics.tech` (plus loopback sink override for local tests). |
| [verify-workspace.js](../../scripts/verify-workspace.js#L26-L27) | Already includes `packages/status-worker` and `packages/status-web`. | **No change needed in Phase 0.** |

---

## 2. Free-Capacity Worksheet (Task 0.2)

### 2.1 Schedule & Math Verification (31-Day Month)

- **Cron expression (UTC):** `30 18 * * *`
- **Timezone check:** `2026-12-31T18:30:00Z` + `05:30` = `2027-01-01T00:00:00+05:30` (**January 1** in `Asia/Kolkata`).
- **Overdue threshold:** `00:30 IST` (`19:00 UTC` previous day).
- **Probe budget (from `design.md`):** concurrency `4`, max attempts `3` (`1` initial + `2` retries), timeout `5 s` per attempt, max `64 KiB` response body per target.

| Workload Metric | Formula | 6 Services | 8 Services | Matches `design.md`? |
| :--- | :--- | ---: | ---: | :--- |
| Scheduled Edge Function runs / month | `31 days × 1` | **31** | **31** | Yes (`31`) |
| Initial HTTP probes / month | `31 × N` | **186** | **248** | Yes (`248`) |
| Max HTTP probe attempts / month (with 2 retries) | `31 × N × 3` | **558** | **744** | Yes (`744`) |
| Retained daily rows (90 IST dates including today) | `90 × N` | **540** | **720** | Yes (`720`) |
| Daily sample upserts / month | `31 × N` | **186** | **248** | Yes |
| Typical wall-clock time per run | 2 batches of up to 4 targets, ~1–2 s each | **~3–5 s** | **~4–6 s** | Well below `150 s` Free cap |
| Worst-case wall-clock time per run | 2 waves × 3 attempts × 5 s + ~2–5 s backoff | **~35–40 s** | **~35–40 s** | Well below `150 s` Free cap |
| Estimated CPU time per run | Header/HTML/JSON check only (no rendering) | **< 100 ms** | **< 100 ms** | Well below `2 s` worker CPU cap |
| Inbound probe bytes (typical, 1 attempt/day) | `~37.6 KB/run` (6) / `~37.9 KB/run` (8) × 31 | **~1.17 MB/mo** | **~1.17 MB/mo** | Very small |
| Inbound probe bytes (worst-case 64 KiB cap) | `64 KiB × max attempts` (`35,712` / `47,616 KiB`) | **~34.9 MiB/mo** | **~46.5 MiB/mo** | Very small |
| Retained DB storage (rows + indexes + state/outbox) | `90 × N` rows (~250 B/row) + indexes + alert state + bounded logs | **~2–4 MB** | **~2–5 MB** | `< 1%` of `500 MB` Free cap |
| `pg_cron` + `pg_net` table logs (31 runs/mo) | 31 rows/mo (`cron.job_run_details` + `net._http_response`) | **< 1 MB/mo** | **< 1 MB/mo** | Add bounded cleanup in Phase 3 |
| Resend operator emails — normal month | Only on 1st failure or 1st recovery transition | **0–12 / mo** | **0–16 / mo** | `< 0.6%` of `3,000/mo` Free cap |
| Resend operator emails — worst-case daily flapping | Alternating fail/recover every single day | **≤ 186 / mo** (≤ 6/day) | **≤ 248 / mo** (≤ 8/day) | `≤ 8.3%` of `3,000/mo`, `≤ 8%` of `100/day` |
| Public history read egress (JSON API) | `~6–14 KB/read` uncached (`~100` reads = `0.6–1.4 MB`; `10,000` reads = `60–140 MB`) | **~6–10 KB/read** | **~8–14 KB/read** | **Must cache** server-side to protect shared `5 GB` egress |

> **Arithmetic note on `design.md`:** All four headline numbers in `design.md` (`31` invocations, `248` initial probes, `744` max attempts, `720` retained daily rows for 8 services in a 31-day month) are **verified exact**.

---

### 2.2 Provider Free-Tier Limits & Sources (Verified 22 December 2026)

| Provider / Resource | Documented Free-Tier Limit | Over-Limit Behavior | Shared With Existing Traffic? | Verified From |
| :--- | :--- | :--- | :--- | :--- |
| **Supabase Database size** | **500 MB** / project | Read-only / upgrade required | **Yes** — shared with all analytics, users, sessions, payments | [Supabase pricing](https://supabase.com/pricing) |
| **Supabase Edge Functions** | **500,000 invocations / mo**, **150 s** wall-clock, **2 s** CPU, **256 MB** RAM, **20 MB** CLI bundle (**5 MB** dashboard) | Hard cap / upgrade | **Yes** (per org/project) | [Supabase Edge Functions limits](https://supabase.com/docs/guides/functions/pricing) |
| **Supabase `pg_cron` + `pg_net`** | Available on Free tier; `pg_net` default timeout is **5,000 ms** (configurable via `timeout_milliseconds` in SQL); async return means `cron.job_run_details` shows SQL dispatch success, **not** Edge Function completion | Resource-bound | **Yes** — shares DB CPU/RAM/disk | [Supabase Cron docs](https://supabase.com/docs/guides/cron/quickstart) |
| **Supabase Inactivity pause** | Pauses after **7 days** of low/no user activity; **`pg_cron` alone does not guarantee exemption** | Project pauses silently; cron stops | **Yes** | [Supabase pricing](https://supabase.com/pricing) |
| **Supabase Log retention** | **1 day** on Free (drops to 1 hour if ingest throttled) | Truncated; no durable audit trail | **Yes** | [Supabase pricing](https://supabase.com/pricing) |
| **Supabase Egress** | **5 GB** uncached + **5 GB** cached / mo | Hard cap / upgrade | **Yes** — shared with all API/dashboard queries | [Supabase pricing](https://supabase.com/pricing) |
| **Resend Free** | **3,000 emails / mo**, **100 emails / day** (resets midnight UTC), **3** verified domains | Hard stop (`429`, no overages) | **Yes** — shared with auth OTP, password reset, contact form, future receipts | [Resend pricing](https://resend.com/pricing) |
| **Vercel Hobby** | 1M CDN requests, 1M Function invocations, 100 GB Fast Data Transfer, 4 CPU-hrs, 360 GB-hrs RAM | 30-day lockout / upgrade | **Yes** — shared across all Vercel projects | [Vercel terms](https://vercel.com/legal/terms) |

> **Important commercial-use finding on Vercel Hobby:** Vercel's Terms of Service state Hobby is strictly for **personal, non-commercial use**. WebPulse Analytics includes commercial subscription plans (`Nano`–`Enterprise`) and payment code, even while production billing is held. Confirm account plan eligibility directly before relying on Vercel Hobby for `status.webpulseanalytics.tech`.

---

### 2.3 Activation Blockers (Unverified / Requires Separate Approval)

Because Phase 0 is strictly local-only (zero access to production dashboards, billing accounts, or hosted DB `brjltpxgthgjiaufycvc`), the following items are **recorded as activation blockers**:

1. **Supabase live headroom unknown:** Current DB size (vs `500 MB`), Edge Function invocations used this cycle (vs `500,000`), egress used this cycle (vs `5 GB` uncached / `5 GB` cached), active project count (vs `2` Free max), and remaining CPU/memory headroom on `brjltpxgthgjiaufycvc` are **unverified**.
2. **Supabase Free inactivity pause risk:** If user/API database traffic stays idle for 7 days, Supabase Free pauses the project and stops `pg_cron` silently. Confirm current project plan and real activity pattern before relying on it for daily checks.
3. **Supabase Cron/Vault/extension state unknown:** Whether `pg_cron`, `pg_net`, and Vault are currently enabled and usable on `brjltpxgthgjiaufycvc` has not been inspected.
4. **Supabase 1-day log retention:** Dashboard logs cannot be relied on for monthly debugging. Durable run outcomes and failure reasons must be stored in bounded DB tables (Phase 1).
5. **Resend shared quota & sender verification unknown:** Current monthly/daily Resend usage (shared with auth/contact emails) and verified DNS status for `noreply@webpulseanalytics.tech` (sender) and `alerts@webpulseanalytics.tech` (operator inbox) are **unverified**.
6. **Vercel Hobby commercial-use eligibility:** Commercial apps do **not** qualify for Hobby under Vercel's Terms of Service. Owner must confirm whether the account is Hobby or Pro and whether `status.webpulseanalytics.tech` complies with terms before activation.
7. **Self-monitoring blind spot:** Supabase Cron + Edge Functions **cannot** detect or email about a total Supabase outage. Keep the independent off-platform reporting architecture intact and clearly label daily check limitations on the status page.
8. **Restricted diagnostics prerequisite for 8 targets:** Adding `database` and `authentication` requires `WP_PLATFORM_DIAGNOSTICS=true`, a dedicated revocable `WP_PLATFORM_DIAGNOSTIC_TOKEN`, and a read-only `WP_PLATFORM_READ_KEY` (never `SUPABASE_SERVICE_KEY`). Until verified, scope remains the **6 safe public targets**.

---

## 3. Phase 0 Exit Summary

- **No production changes were made.** No migrations, Edge Functions, Cron jobs, emails, deployments, or billing changes were executed.
- **Zero-cost feasibility:** Workload math fits comfortably inside Supabase Free (`~0.01%` of Edge Function invocations, `< 1%` of DB storage for monitoring data itself) and Resend Free (`0–8%` of daily/monthly quota even under worst-case flapping), **subject to confirming existing shared headroom and plan/commercial-terms eligibility above**.
- **Next step (not started here):** Wait for explicit user approval to begin **Phase 1 — Store observations locally** (`openspec/changes/enable-daily-platform-monitoring/tasks.md`).
