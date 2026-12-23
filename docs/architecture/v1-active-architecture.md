# V1 active architecture

As of 23 December 2026, V1 is the active dashboard in the local freeze branch. GitHub main and development still contain the original build definitions. The public repository retains both source trees.

| Surface | Runtime and owner | Boundary |
| --- | --- | --- |
| app.webpulseanalytics.tech | packages/web-v1, webpulse-v1, React/Vite on 5173 | V1 owns the dashboard, authentication UI, analytics, settings and billing UI. Build only its workspace for the app. |
| www.webpulseanalytics.tech and apex | packages/marketing, webpulse-site, Vite on 5174 | Marketing, pricing, documentation, portal navigation and CDN routing. The local UI offers the V1 tour only. Legacy /beta routes fall through to the marketing not-found page. |
| cdn.webpulseanalytics.tech/tracker.js | packages/tracker, served through site infrastructure | Dependency-free browser SDK. Keep legacy and versioned tracking routes and beacon contracts. |
| api.webpulseanalytics.tech | packages/server, webpulse-api, Express on 3000 locally | REST, sessions, project permissions, entitlements, telemetry, billing and webhooks. Persistent Node supports Socket.IO. Functions must not start listeners or timers. |
| Status and operations | packages/status-web, packages/status-worker and Supabase functions | Keep workers, retention, daily probes and incident history separate from the dashboard release. |
| beta.webpulseanalytics.tech | packages/web-v2, webpulse-beta and legacy web-pulse-analytics-beta | Archived dashboard. Both projects require Vercel sign-in, with Git disconnected. Keep V2 code, dependencies and migration history recoverable. |

## Shared contracts

Browsers call the API. The API checks session revocation, CSRF, allowed origins, project membership and subscription limits before data access. Preserve public tracking validation and rate limits, Redis controls, Socket.IO project authorization and Razorpay billing hold. The tracker and V1 share no V2 UI. Shared constants, types and utilities still describe both dashboards.

Keep Supabase PostgreSQL, RLS, user sessions, project records, usage, analytics, plans and integrations intact. No V2-only backend or storage service was confirmed. Preserve v2_beta authorization and test coverage. Restricting a frontend does not disable a shared API. Local status checks exclude the frozen dashboard. The live monitors still use their deployed configuration and may report an outage until a separately approved rollout.

## Local workflow

Use Node 24 with the root lockfile. Run npm ci and npm --workspace=@webpulse/tracker run build. Start npm run dev:isolated with local PostgreSQL and PostgREST, npm run dev:v1 and optionally npm run dev:marketing in separate terminals. Use npm run build:v1 for the V1 artifact. The root build, lint, test and typecheck commands select the nine active workspaces. Keep those selections aligned when adding a workspace.

The full Compose profile runs the API, tracker CDN, V1 and marketing. The frozen extension is reference data. The frontend image copies the V2 manifest for dependency resolution and excludes V2 application source. Explicit npm --workspaces commands can still reach V2. The default browser acceptance run checks V1, marketing and shared backend behavior. The platform drill checks the marketing and V1 shells plus API, authentication, ingestion, database and billing diagnostics.

See the [freeze report](../operations/v2-freeze-report.md) and [recovery steps](../operations/v2-reactivation-guide.md).
