# Final Release Readiness Report

**Verification window** 19–20 December 2026
**Candidate base** `development` at `d28d082` with the same tracked tree as the tested base `b2636a9`.
**Production status** Deployment and billing holds remain active. The local acceptance runs below preceded GitHub review. No production migration was applied.

---

## Current candidate decision

**BLOCKED.** Keep production deployment and billing holds in place. The [uninterrupted Docker acceptance](../local-container-acceptance.md) passed on 20 December from 14:44:14 through 14:50:41 UTC. Acceptance, automatic cleanup and the WSL launcher each exited 0. The corrected helper removed the empty BuildKit and runner groups before removing the parent. Independent checks confirmed the private cgroup, socket and PID file were absent. One invocation covered fresh Community, fresh Cloud and upgraded Cloud, including the restart checks. A temporary job memory limit resolved the WSL interruption. The resource inventory matched after teardown. No deployment, production migration or release approval is implied by local verification.

Both [local Chrome journeys](browser-acceptance.md) passed. Community completed 18 checks and Cloud completed 19. Together they produced 462 distinct edition, viewport and theme samples and 137 screenshots. All 60 automated accessibility scans passed after targeted corrections. Some contrast checks require manual review. Both editions verified V2 plot geometry after a blank chart was found in screenshot review. Browser controls covered registration, OTP, project creation and origin configuration, snippet copying, invitation, settings, CSV export, profile and password changes and logout. A separate API and SQL sequence verified invitations, roles, removal and revoked access. Public origin verification used a database fixture.

In both editions, V1 displayed three total hits and retained the total after reload. V2 showed two views and one event for the selected project. Three hits produced three V1 overview refreshes across an automatic WebSocket rejoin after listener restart. Removed viewers could not rejoin. Nano received HTTP 403 PROJECT_LIMIT_REACHED without another project and could not access V2. Community and a local Pro fixture accessed V2.

Application fixes included project-level analytics authorization, UTC chart buckets, dashboard totals, room resubscription, password session revocation and notification, checkout feedback and narrow-screen controls. Password writes use the row timestamp to avoid putting hashes in request URLs. The new forward-only migration `20261220070800_revoke_sessions_on_password_change.sql` invalidates existing login and reset tokens in the password transaction. An injected revocation error rolled back the password in all three local schemas. The server's subsequent session call remains for older installations. Email delivery is outside the transaction. The trigger has not been installed in production.

The local database suite passed 45 checks across fresh Community, fresh Cloud and legacy upgrade fixtures. Static checks passed for 28 migration files. Separate downgrade and restart suites passed. The backup and restore suite passed three checks under WSL with PostgreSQL 18.3, including credential revocation after restoration. The simulated Razorpay gateway passed its integration suite. Hosted checkout uses a separate optional Chrome flow.

The [live Redis 8.0.5 test](backup-and-recovery.md) used HTTP workers 567 and 581. Redis PID 561 stopped at 08:06:32 UTC and PID 599 started at 08:06:35 UTC. Both limit paths returned LIMIT_STORE_UNAVAILABLE with HTTP status 503 during downtime. Distributed limits and peer Socket.IO delivery passed again on the original clients. The rerun completed cleanup.

On 20 December the workspace, example environment, syntax, migration and tracker build checks passed. Lint, typecheck and sequential builds passed. Vite reported chunks over 500 kB. The Community run passed 236 tests, comprising 135 server, 21 tracker, 26 shared, 12 marketing, 26 V1 and 16 V2. Cloud passed 135 server tests. TypeScript 5.9.3 from a separate offline installation passed `tsc --noEmit --project shared/types/tsconfig.json --skipLibCheck false`. The verdict suite passed 16 subprocess cases including 15 negative controls. Five provider network tests also passed. A controlled uncaught exception in a second Chrome page correctly failed the verdict and exited 1.

The [hosted checkout](provider-verification.md) passed 25 checks on 20 December, including cancel, failure, success, receipt and downgrade with test credentials. The provider accepted the synthetic address and the paced run stayed within the unchanged API limit. Known provider warnings and intentionally isolated scripts are recorded separately. The in-memory collector proves application dispatch only. Mailbox delivery, real Google consent, public domain verification, provider webhook delivery and live settlement remain unverified.

The application merged through development in [PR #142](https://github.com/heyshreee/Web-Pulse-Analytics/pull/142). [CI](https://github.com/heyshreee/Web-Pulse-Analytics/actions/runs/50643748826), [Security](https://github.com/heyshreee/Web-Pulse-Analytics/actions/runs/50643748764) and [CodeQL](https://github.com/heyshreee/Web-Pulse-Analytics/actions/runs/50643748801) passed on main at 8c90078. Recheck the exact cutover SHA. Keep billing disabled pending a separate decision. See the [release checklist](production-release-checklist.md), [browser acceptance](browser-acceptance.md) and [container reproduction](../local-container-acceptance.md).

## Review follow-up

GitHub review flagged a synthetic payment identifier, raw exception messages in three loopback proxies, a reflected fixture URL and missing limits in the legacy visitor router. The candidate generates a new identifier per run, returns generic JSON on proxy failure, uses fixed fixture page names and applies the dashboard IP and plan limiters. The server passed 135 tests, lint, typecheck and build. The downgrade and simulated payment suites passed again. The hosted checkout evidence predates those fixture edits.

Read-only checks on 20 December confirmed that production still lacked the accounting columns, sharing flag, Alpha ledger and password trigger. The owner authorized Git operations, backup and isolated rehearsal. Production database changes and a write pause require separate approval.

[PR #141](https://github.com/heyshreee/Web-Pulse-Analytics/pull/141) passed all 15 checks and merged into development as `3992786`. Both local browser audits passed again on the reviewed tree with 37 steps, 462 samples, 137 screenshots and 60 accessibility scans. The first [release PR run](https://github.com/heyshreee/Web-Pulse-Analytics/actions/runs/50641773607) reported an asynchronous connection termination after a PostgreSQL subtest. The harness now waits for client end events before stopping PostgreSQL. All 45 tests passed three times on Windows and once on Linux after that correction.

### Production snapshot rehearsal

On 20 December 2026 the owner completed CLI login. A full logical PostgreSQL dump from production completed without warnings and was encrypted outside the repository. The encrypted file SHA-256 is `0b0eafb8093e26604bdb5c9a50eb9d6de13c0ef557e3e6d2c661b11bea14dfc6`. Repeated restores ran in network-isolated PostgreSQL 18.3 from the PostgreSQL 17 snapshot. Seven schemas were restored with grants and local roles. Scheduled jobs and their history were loaded as inert records. The Vault data stream was empty. This verifies the application database rehearsal. Managed services, storage object files, original role ownership and actual hosted PostgREST cache refresh remain outside this test.

Both migrations passed in separate transactions on the copy. Every project/month total and counter matched. The restricted archive preserved every original duplicate including survivors. Existing sessions and payments were unchanged. A synthetic password change revoked both session and reset credentials only for the changed account. An unchanged hash preserved credentials and an injected revocation failure rolled back the password update. Catalog permission checks passed and a local listener received the schema reload notification.

Production remained on the legacy schema. Obtain explicit approval for the write pause and each migration. Take a fresh recovery snapshot and reconcile again at cutover. Deployment and billing holds remain active.

## Historical executive summary

- **Self-host Community:** **PARTIALLY VERIFIED** (all local builds, lint, typecheck, and 131/131 server tests pass; prior 11-container Docker acceptance run passed in `flow11.log`; current host lacks an installed Docker daemon and real personal mailbox/public DNS/real Google consent remain external manual checks).
- **Cloud:** **BLOCKED for production ingestion** until the rehearsed forward-only repair `supabase/migrations/20261219101752_reconcile_legacy_accounting.sql` is explicitly approved, backed up, rehearsed on a restored copy, and applied to `brjltpxgthgjiaufycvc`.
- **Previous Vite OOM issue:** **Resolved** locally. Root cause was low Windows virtual commit charge (`~2.5 GB` free). Running builds sequentially with `GOMAXPROCS=1`, `GOGC=25`, and `NODE_OPTIONS=--max-old-space-size=1536` built `webpulse-v1` (12.29s), `webpulse-v2` (12.04s), and `webpulse-marketing` (4.34s) cleanly.

---

## Historical verification summary by area

| Area | Status | Evidence |
|---|---|---|
| Workspace verification (`scripts/verify-workspace.js`) | PASS | 8 workspaces, `VERSION=1.0.0`, `@webpulse/tracker` isolation, 30 root scripts |
| Example env check (`scripts/check-env.js --mode=example`) | PASS | 49 documented variables |
| Syntax & static migration checks | PASS | 91 server files; 27 migration files |
| `@webpulse/tracker` build & tests | PASS | `tracker.js` 21,972 B, `tracker.min.js` 9,397 B; 21/21 tests |
| `@webpulse/constants` tests | PASS | 6/6 tests |
| `@webpulse/utilities` tests | PASS | 16/16 tests |
| `@webpulse/types` typecheck | PASS | Structural fallback check (`tsc` not installed) |
| `@webpulse/server` (Community, `CLOUD_MODE=false`) | PASS | Lint, typecheck, build, **132/132** tests |
| `@webpulse/server` (Cloud, `CLOUD_MODE=true`) | PASS | Lint, typecheck, build, **132/132** tests |
| `webpulse-v1` lint, typecheck, tests, build | PASS | 26/26 tests; build succeeded in 12.29s (`three.module` chunk 516.89 kB / 130.12 kB gzip) |
| `webpulse-v2` lint, typecheck, tests, build | PASS | 16/16 tests; build succeeded in 12.04s (`three.module` chunk 516.89 kB / 130.12 kB gzip) |
| `webpulse-marketing` lint, typecheck, tests, build | PASS | 12/12 tests; build succeeded in 4.34s |
| Prior Docker acceptance (`~/wp-local-65-8/accept/flow11.log`) | PASS (prior run) | Community 8/8, Cloud 9/9, upgraded Cloud documented in `local-container-acceptance.md` |
| Fresh Docker acceptance rerun (this session) | BLOCKED | Unpacked binaries found at `~/wp-local-65-8/usr/bin/{docker,dockerd}`, but Windows free virtual commit charge dropped to `656 MB`; daemon not started for host safety |
| Interactive browser journey rerun (this session) | NOT TESTED | Not rerun in this session; see prior results in `mode-verification.md` |
| Production read-only health & headers | PASS | `/health` 200, `/api/v1/track/script.js` 200, `/api/v1/meta` 200, `/api/v1/projects` anon 401, untrusted origin 403 |
| Production Cloud analytics ingestion | BLOCKED | Legacy DB schema mismatch pending `20261219101752_reconcile_legacy_accounting.sql` |
| Live Google OAuth user consent / personal email / public DNS / external Razorpay webhook | BLOCKED | Requires external provider credentials, public domain, or owner consent |

---

## Historical code fixes

1. **`packages/server/src/services/email.service.js`** — Scrubbed recipient email addresses and raw provider error objects across all 11 email methods (`sendContactRequest`, `sendVerificationEmail`, `sendPasswordResetEmail`, `sendPaymentSuccessEmail`, `sendPaymentFailedEmail`, `sendNewLoginEmail`, `sendPasswordChangedEmail`, `sendReportReadyEmail`, `sendPlanDowngradedEmail`, `sendReceiptEmail`, `sendWelcomeEmail`).
2. **`packages/server/src/controllers/payment.controller.js`** — Made `POST /api/v1/payment/downgrade` atomic and idempotent via conditional `.neq('plan', 'nano').select('id').maybeSingle()` so concurrent/repeated downgrades produce at most one activity log and one downgrade email; also masked `.catch(console.error)` on downgrade email dispatch.
3. **`packages/server/tests/billing-policy.test.js`** — Added assertions for concurrent downgrade requests (single activity log, single email), failed DB update (`500`, zero side effects), and repeated `nano` downgrade.
4. **`packages/server/tests/email-privacy.test.js`** — Added regression test asserting none of the 11 `EmailService` methods log recipient emails, OTPs, reset tokens, payment IDs, or secret message bodies.

All pre-existing uncommitted changes in the working tree were preserved intact.

---

## Historical feature parity matrix

| Feature | Community | Cloud | Cloud Tier | Backend | DB / Migration | Browser | Notes |
|---|---|---|---|---|---|---|---|
| Dashboard analytics (V1) | Yes | Yes | Nano+ | PASS | PASS | PARTIALLY VERIFIED | `web-v1` build + 26/26 tests pass |
| V2 Beta observatory | Yes | Yes | Pro/Max/Enterprise | PASS | PASS | PARTIALLY VERIFIED | `web-v2` build + 16/16 tests pass |
| Project management | Yes | Yes | Nano (1), Lite (3), Pro+ | PASS | PASS | PARTIALLY VERIFIED | Atomic quota RPC in Cloud |
| Live visitors / Socket.IO | Yes | Yes | Nano+ | PASS | PASS | PARTIALLY VERIFIED | Per-membership room isolation |
| Pageviews & custom events | Yes | Yes | Monthly quota | PASS | BLOCKED (prod) | PARTIALLY VERIFIED | Production DB needs accounting repair |
| Team invitations & roles | Yes | Yes | Plan seat limits | PASS | PASS | PARTIALLY VERIFIED | Transactional invitation RPC |
| API keys & rotation | Yes | Yes | Plan limits | PASS | PASS | PARTIALLY VERIFIED | Atomic conditional rotation RPC |
| CSV exports | Yes | Yes | Nano+ | PASS | PASS | PARTIALLY VERIFIED | Prior Docker acceptance passed |
| Notifications & activity logs | Yes | Yes | Nano+ | PASS | PASS | PARTIALLY VERIFIED | Password-changed log PII removed |
| Domain verification (TXT & file) | Yes | Yes | Origin limits | PASS | PASS | PARTIALLY VERIFIED | Exact proof match enforced |
| Public sharing | Yes | Yes | Nano+ | PASS | BLOCKED (prod) | PARTIALLY VERIFIED | `projects.is_public_shared` in repair migration |
| Razorpay billing & receipts | Disabled (`503`) | Held in prod | Paid tiers | PASS (test) | PASS (local) | PARTIALLY VERIFIED | Prod billing remains disabled |
| Telegram integration | Optional | Plan-gated | Pro/Max+ | PASS | PASS | NOT TESTED | Requires bot token |

---

## Historical production read-only timing measurements (19 December 2026)

7 sequential fresh HTTPS requests to `https://api.webpulseanalytics.tech/health` (`curl.exe`):
- Samples (ms): `492`, `411`, `432`, `498`, `466`, `464`, `448`
- Nearest-rank **p50:** `464 ms`
- Nearest-rank **p95:** `498 ms`
- Median DNS: `~10 ms`, TCP: `~63 ms`, TLS: `~141 ms`, TTFB: `~463 ms`
- Initial `scripts/health-check.js` run: `/health` HTTP 200 in `2245 ms`; `/api/v1/track/script.js` HTTP 200 in `444 ms`.
- Note: Cold-start attribution requires runtime logs and is not inferred from HTTP timing alone.

---

## Related Reports

- [Cloud Verification](cloud-verification.md)
- [Self-Host Verification](selfhost-verification.md)
- [Production Release Checklist](production-release-checklist.md)
- [Feature Verification Matrix](feature-verification-matrix.md)
- [Browser Acceptance Status](browser-acceptance.md)
- [Backup, Restore & Resilience Status](backup-and-recovery.md)
- [Provider Integration Verification](provider-verification.md)
- [Dual-Deployment Release Runbook](dual-release.md)
- [Mode Verification Notes](mode-verification.md)
