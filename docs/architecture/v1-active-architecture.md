# V1 active architecture

As of 23 December 2026, V1 is the only dashboard workspace. All 27 remaining GitHub branch tips exclude `packages/web-v2` and legacy `apps/v2`. At the audit, `development` (`b46549f`) and `main` (`44617cc`) had identical file trees.

| Surface | Runtime and owner | Boundary |
| --- | --- | --- |
| app.webpulseanalytics.tech | packages/web-v1, webpulse-v1, React/Vite on 5173 | V1 owns the dashboard, authentication UI, analytics, settings and billing UI. Build only its workspace for the app. |
| www.webpulseanalytics.tech and apex | packages/marketing, webpulse-site, Vite on 5174 | Marketing, pricing, documentation, portal navigation and CDN routing. Only the V1 tour is available. Legacy `/beta` routes render the marketing not-found page. |
| cdn.webpulseanalytics.tech/tracker.js | packages/tracker, served through site infrastructure | Dependency-free browser SDK. Keep legacy and versioned tracking routes and beacon contracts. |
| api.webpulseanalytics.tech | packages/server, webpulse-api, Express on 3000 locally | REST, sessions, project permissions, entitlements, telemetry, billing and webhooks. Persistent Node supports Socket.IO. Functions must not start listeners or timers. |
| status.webpulseanalytics.tech | packages/status-web, webpulse-status | Vercel Functions serve on-demand checks and read daily history. Automatic Git deployment is disconnected. |
| Daily uptime | Supabase project `brjltpxgthgjiaufycvc`, `platform-daily-monitor` v3 | Scheduled observations and operator alerts are separate from customer status pages. |
| beta.webpulseanalytics.tech | webpulse-beta and legacy web-pulse-analytics-beta | Retained deployments require Vercel sign-in. Both projects are disconnected from Git. Their configured source path is absent from current branches. |

## Production release

Marketing, V1 and the status site serve builds from `main` at `44617cc`. The shared API, daily monitor and both protected Beta deployments stayed on their previous versions. The [freeze report](../operations/v2-freeze-report.md) lists the serving deployment IDs.

In a signed-in production session, the V1 dashboard rendered four KPI panels and billing showed the current plan and plan choices. Neither page displayed V2 links or issued V2 requests. The checks left subscriptions and payments unchanged.

## Shared contracts

Browsers call the API. The API checks session revocation, CSRF, allowed origins, project membership and subscription limits before data access. Preserve public tracking validation and rate limits, Redis controls, Socket.IO project authorization and Razorpay billing hold. The tracker and V1 share no V2 UI. Shared constants, types and utilities still describe both dashboards.

Keep PostgreSQL, RLS, sessions, project records, usage, analytics, billing and integrations intact. V1 and V2 share the API. Preserve `v2_beta` authorization and its tests. A shared domain constant does not expose a navigation link.

## Production monitoring

- The [status API](https://status.webpulseanalytics.tech/api/v1/platform/status) checks the website, V1, API health and tracker CDN on demand. Page refreshes do not write daily observations.
- The daily function probes those four targets plus documentation. The daily check runs at 18:30 UTC (00:00 IST the next day). The overdue check runs at 19:00 UTC (00:30 IST). Both schedules remain active.
- The function omits Beta probes and rejects queued Beta emails. Separately, `public.platform_daily_services` retains the `v2` row with `enabled = false`. The other five services remain enabled. Existing observations and alert history were preserved under normal retention. The status site also filters Beta from signed snapshots and daily history.
- The private observer in `packages/status-worker` covers seven components in source. It was outside this deployment. The production status site uses on-demand checks.

## Deployment holds

The GitHub deployment orchestrator remains manually disabled. The original V2 workflow is archived under `.github/frozen/`. The CI job retaining the Beta name now verifies that the package directory and lockfile entries are absent. Release packaging excludes V2. Marketing, V1 and the API retain their Vercel `exit 0` ignored-build commands. Both Beta projects require authentication on all URLs.

## Local workflow

Use Node 24 with the root lockfile. Run npm ci and npm --workspace=@webpulse/tracker run build. Start npm run dev:isolated with local PostgreSQL and PostgREST, npm run dev:v1 and optionally npm run dev:marketing in separate terminals. Use npm run build:v1 for the V1 artifact. The root build, lint, test and typecheck commands select the nine active workspaces. Keep those selections aligned when adding a workspace.

The full Compose profile runs the API, tracker CDN, V1 and marketing. Neither Docker image copies the V2 manifest. The browser suite checks V1, marketing and shared backend behavior and rejects `--include-beta`. The platform drill checks the marketing and V1 shells plus API, authentication, ingestion, database and billing diagnostics.

## Recovery boundary

Use the verified local snapshot and Git bundle in `F:\WebPulse-Archive\V2-Beta` for recovery. All 134 `v2-dist` artifacts were deleted from GitHub Actions. Older commits, pull request references and protected deployments remain. The root `.gitignore` covers both retired paths and the recovery bundle filename.

See the [freeze report](../operations/v2-freeze-report.md) and [recovery steps](../operations/v2-reactivation-guide.md).
