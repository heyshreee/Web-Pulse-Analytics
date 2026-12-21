# Browser acceptance

## 20 December 2026 verification

| Evidence directory under wp-rc20 | UTC | Checks | Unique layout samples | Screenshots | Accessibility scans | Status |
| --- | --- | --- | --- | --- | --- | --- |
| confirmed-community | 14:28:52–14:32:43 | 18 | 224 | 66 | 28 | PASS |
| verified-cloud | 08:08:47–08:12:43 | 19 | 238 | 71 | 32 | PASS |
| hosted-paced | 07:46:18–07:52:18 | 25 | 238 | 71 | NOT TESTED | PASS |

All recorded steps passed, all screenshot paths existed and each results.json had empty failure lists. The [hosted checkout](provider-verification.md) preceded the final chart, footer and contrast changes. Both subsequent journeys ran locally without payment credentials. The Cloud run used a Pro fixture after checking Nano. Community included one further wait for the sidebar transition before measuring V2 at the 1024-pixel breakpoint.

Screenshot review found a blank V2 chart despite correct KPI totals. A percentage max-width on the Recharts wrapper used the library's zero-width sizing element. Removing the rule restored the plot. The runner now measures the curve at all seven sizes with each theme. Both editions recorded widths from 264 to 1480 pixels. The narrow V1 footer now reflects actual WebSocket connection state. The runner checks that text across disconnect and recovery.

The first accessibility scans found contrast, link styling, filter labels, accessible name and keyboard scrolling issues. These were corrected. No violations were reported across 60 final samples. Each edition had 16 samples with incomplete color contrast results. Representative screenshots were inspected, including mobile analytics, the footer, V2 and desktop chart. Full manual contrast and screen-reader coverage remain open.

BrowserContext now listens for weberror across pages. An uncaught TypeError in a second Chrome page produced a false verdict and exit 1. The 16 verdict subprocess tests and five provider tests passed. The first audit implementation could exit 1 while leaving a green functional report. Missing and failed audits now fail both. Earlier attempts remain separate, including an interrupted V2 server during Windows memory pressure. The runner releases the marketing process after navigation to registration and limits esbuild memory and concurrency.

## Earlier local browser runs

| Edition | Date and UTC interval | Steps | Distinct layout samples | Screenshots | Verdict |
| --- | --- | --- | --- | --- | --- |
| Community | 20 December 2026, 06:55:05–06:58:34 | 17 | 224 | 66 | PASS |
| Cloud with Nano and Pro fixture | 19 December 2026, 17:55:23–17:59:15 | 18 | 238 | 71 | PASS |

The reports in `community-20/results.json` and `settled-cloud/results.json` had no failed or missing step, browser or network error, blocked request or overflow. All 137 screenshot paths existed. Representative inspection included the 360-pixel project dialog, mobile docs, chart, team settings, billing and V2, and desktop dashboard samples. Each edition exercised seven sizes under both theme preferences. The 16 Community surfaces and 17 Cloud surfaces include marketing, auth and project pages. Cloud also includes billing. A separate [hosted run](provider-verification.md) failed.

The Community rerun followed an interrupted process that left an incomplete false report. An independent occupied-port test on 20 December started the real launcher with a loopback fixture already listening on port 3000. It exited 1, persisted EADDRINUSE, recorded 17 missing phases and kept the verdict false. The 14 verdict subprocess tests also passed again.

## Reproduction

Run from the repository root with Node 22 or later, Chrome, playwright-core, pg, PostgreSQL server tools and PostgREST. Use a separate directory outside the checkout for each evidence set. Run one edition at a time.

The default loopback ports are 3000 and 5173–5175. If you already have dashboards running, use `node scripts/test-browser-acceptance.mjs --alternate-ports` in the loop below. This starts a disposable API on 3200 and V1, marketing and V2 on 5373–5375, leaving your existing accounts and projects alone. Add `--audit` with axe-core installed to include accessibility checks.

```powershell
node --test scripts/acceptance/verdict.test.mjs scripts/acceptance/provider-network.test.mjs
foreach ($edition in 'community','cloud') {
    $env:EDITION = $edition
    $env:EVIDENCE_DIR = Join-Path $env:TEMP "webpulse-browser-evidence/$edition"
    node scripts/test-browser-acceptance.mjs
    if ($LASTEXITCODE -ne 0) { throw "Acceptance failed for $edition" }
}
```

Set PG_BIN to the PostgreSQL bin directory and POSTGREST_BIN to the executable. PLAYWRIGHT_MODULE and NODE_PATH can point to external installations. Use a disposable, nonproduction workstation. For an optional real hosted Cloud checkout, set WP_TEST_CHECKOUT_FILE to the path of a private file with the Razorpay test key pair. This creates external **test** orders. Leave the variable unset for local runs. No webhooks are configured. The independent test-razorpay-flows.mjs suite uses a simulated gateway.

## Interpreting evidence

- Review results.json, including missing phases and all failure arrays. The initial report is incomplete and fails closed. The --diagnostic option deliberately omits responsive coverage and cannot pass acceptance. With hosted mode enabled, --cancel-only stops provider testing after dismissal and must also exit nonzero.
- The harness runs a synthetic account against local PostgreSQL, PostgREST, Express, Socket.IO, Vite and Chrome. It captures outbound email in memory. Fonts, the globe dataset and GeoIP are isolated. No real mailbox, geographic data or public DNS ownership is certified. The project origin is configured through the form and marked verified in SQL for ingestion.
- The controlled sequence is one visitor and session, two views, one signup_click and three charged Cloud hits. Real-time recovery restarts the HTTP and Socket.IO servers in-process. A separate project-room check uses a viewer token before and after removal.
- Cloud Nano and a Pro fixture are distinct states. Only steps labelled Hosted exercise provider checkout. The separate Pro fixture comes from the disposable database.
- Dashboard themes follow application storage and computed tokens. Marketing and authentication intentionally stay dark with either preference. Seven widths run under each preference. Screenshots are sampled at 390 and 1440 pixels. Automated measurements and representative visual inspection do not constitute a full accessibility audit.
- Run node scripts/test-redis-recovery.mjs with redis-server on PATH for the independent outage test. It forks two HTTP workers using the application limiters, exercises shared limits directly and checks distribution between two Socket.IO servers. The separate Docker tests run the complete backend on two nodes.
- Optional accessibility checks require axe-core (tested with 4.14.1 via NODE_PATH). Use `--audit` to write accessibility.json alongside results.json. These checks run in the local top document at 390 and 1440 pixels for both preferences. They exclude third-party frames. The audit requires all 28 Community or 32 Cloud scans. Violations or missing samples fail the recorded accessibility step and the process. Incomplete rules still require manual review.
- For hosted runs, inspect checkoutObservations as well as the failure lists. They identify specific optional script blocks, SDK header warnings and cancelled provider requests. The runner requires a successful consent POST and checks V2 entitlement before and after the paid period. Unexpected HTTP errors still fail the run. See [provider verification](provider-verification.md).

## 19 December 2026 investigation

The initial stricter Community run completed all 17 steps but failed on two externally classified aborted requests. The initial Cloud run completed 18 steps but had three Vite 504s for react-dom.js. The mobile docs screenshot showed a client error boundary at the correct URL. Both runs returned 1. The runner now gives each Vite child a private environment directory and optimizer cache, includes React DOM at startup, waits for navigation to settle and inspects the rendered marketing content. The checks still count HTTP and network failures.

Later runs exposed aborted analytics and globe requests when an SPA navigation replaced a document with work still pending. A fresh load-state check alone can reuse the previous idle state. The runner tracks pending fetches, waits for the route to settle and checks the analytics curve before screenshots. The Cloud run finished before the final navigation timeout adjustment. After a Community V2 connection refusal under memory pressure and a cold marketing load timeout with constrained build concurrency, navigation was given the same 30-second budget as the protected route helper. Ordinary control waits remain eight seconds.

The verdict suite runs each case in a fresh process. The clean control returned 0. All 13 negative cases returned 1 with a false result, including a false step, HTTP 500, unexpected 429, network failure, redirect, missing content, overflow, skipped phase, missing Nano gate, missing hosted phase, console error, page error and forbidden host.

See [release readiness](final-release-readiness.md) for current results and outstanding checks.
