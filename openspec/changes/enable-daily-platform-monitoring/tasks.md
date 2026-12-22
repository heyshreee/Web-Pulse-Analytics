# Tasks

## Beginner walkthrough

1. Open the WebPulse folder in Codex. Read `proposal.md` for scope, then `specs/platform-status/spec.md` for examples of correct behavior. The technical choices are in `design.md`.
2. In the terminal at the repository root, run `openspec validate enable-daily-platform-monitoring --strict`. This checks the plan. Nothing is deployed.
3. In Codex chat, paste the following request when ready.

> Using OpenSpec, apply only Phase 0 of enable-daily-platform-monitoring. Work locally, explain each result in plain language, and mark only verified tasks complete. Do not access production, deploy, spend money or send real email. Stop after this phase.

4. Read the report and run `openspec list` to check progress. Repeat the request with the next phase number, one at a time. Keep the same local-only restrictions.
5. Stop after Phase 8. Review the rehearsal and any remaining blockers before considering a separate production rollout. Do not paste credentials into chat.

## 0. Phase 0 — Check feasibility

- [x] 0.1 Map the existing service IDs, monitoring tables, daily results, signed feed and delivery queue to the proposed features. Document reuse decisions and identify which endpoints can be checked safely.
- [x] 0.2 Write a free-capacity worksheet for six and eight services. Include retries, function runtime, email, storage, logs, reads and egress. Verify the 31-day example and record unverified account limits as activation blockers.

Evidence: [DAILY_MONITORING_PHASE_0.md](../../../docs/status/DAILY_MONITORING_PHASE_0.md) (local audit only; no production changes).

## 1. Phase 1 — Store observations locally

- [x] 1.1 Build a local upgrade fixture and add only necessary forward migrations, types and restricted operations. Verify schema upgrade, RLS, denied public writes and unchanged customer data.
- [ ] 1.2 Implement India-date uniqueness, run leases and retention. Test year rollover, simultaneous writers, expired leases and day 91 pruning while preserving unresolved alerts.

Evidence: [20261222100000_platform_daily_monitoring.sql](../../../supabase/migrations/20261222100000_platform_daily_monitoring.sql) and [20261222100400_platform_daily_review_fixes.sql](../../../supabase/migrations/20261222100400_platform_daily_review_fixes.sql), mirrored in `supabase/development_full_schema.sql`, typed in `shared/types`, and tested by [platform-daily-schema.mjs](../../../scripts/acceptance/platform-daily-schema.mjs) (wired into `scripts/test-phase35-postgres.mjs`). **Reopened during final pre-release review:** local PGlite WASM verified rollover, lease takeover/fencing, uniqueness, and day-91 pruning, but true multi-connection PostgreSQL 17 concurrent writer testing still requires `PG_BIN`/`pg` (or CI `postgres:17`) because PostgreSQL server binaries are not installed on this host.

## 2. Phase 2 — Check the services

- [ ] 2.1 Build the fixed-target Edge Function with time, byte and concurrency limits. Test expected content, redirects, bad TLS, authentication rejection and refusal of user-supplied URLs.
- [x] 2.2 Test two bounded retries, success on attempt three, confirmed failure and observer faults. Verify each case records only one sanitized daily outcome.

Evidence: [core.ts](../../../supabase/functions/platform-daily-monitor/core.ts), [index.ts](../../../supabase/functions/platform-daily-monitor/index.ts), and [email.ts](../../../supabase/functions/platform-daily-monitor/email.ts) tested locally by [platform-daily-probe.test.mjs](../../../scripts/acceptance/platform-daily-probe.test.mjs) (8/8 passed on Node 24 including UTF-8 byte limit, Content-Type check, separate `apikey` vs JWT, `prune_expired`, and `finish_run('failed')` recovery). **2.1 reopened during final pre-release review:** `deno` and `postgrest` binaries are not installed on this host, so real Deno runtime + PostgREST gateway verification must run before rollout or archive.

## 3. Phase 3 — Schedule midnight IST

- [x] 3.1 Prepare disabled-by-default Cron configuration and restricted invocation instructions. Verify a local simulated 18:30 UTC run lands on the next India date without visitors.
- [x] 3.2 Test duplicate triggers, the 00:30 IST overdue boundary, pause and resume, quota stops and log cleanup. Document secure configuration without including secrets.

Evidence: [20261222100100_platform_daily_scheduler.sql](../../../supabase/migrations/20261222100100_platform_daily_scheduler.sql), disabled-by-default reference [platform_daily_cron.sql](../../../supabase/platform_daily_cron.sql), and [DAILY_MONITORING_CRON.md](../../../docs/status/DAILY_MONITORING_CRON.md). Verified locally in PGlite (18:30 UTC rollover, duplicate triggers, 00:30 IST overdue boundary, pause/resume, monthly quota stop). No live Cron job created or activated.

## 4. Phase 4 — Calculate daily history

- [x] 4.1 Implement a bounded public read with 90 dates per service. Test coverage, eligibility, maintenance, pre-enrollment dates and zero denominators against the spec examples.
- [x] 4.2 Verify sanitized output and fallback during database failure. Confirm the existing signed outage, on-demand checks and customer history remain intact.

Evidence: [20261222100200_platform_daily_history.sql](../../../supabase/migrations/20261222100200_platform_daily_history.sql), [daily-history.js](../../../packages/status-web/src/daily-history.js), and [daily-history.test.js](../../../packages/status-web/tests/daily-history.test.js). Verified in PGlite (exact 90 IST dates, `9/10` = `90%`, `10/12` coverage, `2` gaps, `78` earlier unobserved, maintenance exclusion, zero denominators, `pending`/`missing` boundary) and `status-web` tests (10/10 passed). Disabled by default (`WP_DAILY_HISTORY_ENABLED` unset).

## 5. Phase 5 — Notify operators

- [x] 5.1 Persist failure and recovery transitions with the outbox. Test repeated failures, manual overrides, maintenance, missing checks and eventual recovery without duplicate alerts.
- [x] 5.2 Integrate Resend using a local email sink. Verify recipient allowlisting, uncertain acknowledgements, retry caps, quota stops and no customer sends. Document pending delivery review.

Evidence: [20261222100300_platform_daily_alert_dispatch.sql](../../../supabase/migrations/20261222100300_platform_daily_alert_dispatch.sql), [email.ts](../../../supabase/functions/platform-daily-monitor/email.ts), and [platform-daily-email.test.mjs](../../../scripts/acceptance/platform-daily-email.test.mjs) (tested against a real loopback HTTP email sink; zero real emails sent). Verified in PGlite: lease expiry → `review`, owner-only `reconcile_operator_alert`, 4-attempt retry cap → `failed`, daily quota stop, recipient allowlist `alerts@webpulseanalytics.tech`, no customer sends.

## 6. Phase 6 — Display the chart

- [x] 6.1 Add accessible daily bars, success and coverage labels, timestamps and a daily cadence notice. Verify exactly 90 positions and no simulated data on the first day.
- [x] 6.2 Test keyboard, pointer and touch details in both themes on desktop and mobile. Confirm refresh never writes a scheduled sample and the marketing link still works.

Evidence: [render.js](../../../packages/status-web/src/render.js), [style.css](../../../packages/status-web/src/style.css), [browser.js](../../../packages/status-web/src/browser.js), [server.js](../../../packages/status-web/src/server.js), and [daily-chart.test.js](../../../packages/status-web/tests/daily-chart.test.js). Verified in real `agent-browser` + Chrome across all 7 widths (`320`, `375`, `390`, `768`, `1024`, `1280`, `1440` px), light/dark themes, keyboard focus, pointer hover, click/touch, outage fallback, and disabled mode with zero console/page errors or horizontal page overflow. Screenshots inspected at `1280px` and `320px`; fixed mobile heading wrap and auto-scroll-to-recent-days. `@webpulse/status-web` `lint`, `typecheck`, `test` (12/12), and `build` passed.

## 7. Phase 7 — Test the whole flow

- [x] 7.1 Simulate 91 days locally, including a missed run, an outage and recovery. Compare the chart, database and email sink with expected outcomes.
- [x] 7.2 Run repository checks and affected workspace lint, typecheck, test and build scripts. Record results and failures alongside local database and Edge Function tests.

Evidence: Full 91-day local simulation passed on PGlite PostgreSQL WASM + loopback HTTP email sink + `render()` HTML output (270 accessible bars across 3 services, exact 90 IST dates after day-91 prune, 1 overdue run, 1 maintenance failure excluded from adjusted rate, exactly 2 emails sent: 1 failure + 1 recovery). Repository checks and `@webpulse/types`, `@webpulse/status-web`, `@webpulse/tracker`, probe, and email tests all passed (`0` failures). See [DAILY_MONITORING_REPORT.md](../../../docs/status/DAILY_MONITORING_REPORT.md).

## 8. Phase 8 — Rehearse and stop

- [x] 8.1 Rehearse disablement and rollback locally. Verify the current status page works without the new history source and no data is deleted.
- [x] 8.2 Deliver a release checklist covering backup, free-plan eligibility, account headroom, scheduler timezone, controlled email verification and independent monitoring limitations. Run strict OpenSpec validation and list unresolved blockers.

Evidence: [DAILY_MONITORING_REPORT.md](../../../docs/status/DAILY_MONITORING_REPORT.md) contains the full beginner-friendly implementation report, local rollback rehearsal results (`266` rows preserved, existing status page intact), production readiness checklist, and unresolved blockers. Strict OpenSpec validation passed (`valid: true`, `0` issues). No production changes, pushes, merges, deployments, or real emails were performed.

## Workflow follow-up

- Keep production unchanged. Review completed work before separately requesting activation or archive.
