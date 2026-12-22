# Customer status pages • Local verification

See [Publish a customer status page](CUSTOMER_PAGES.md) for the customer journey. This phase adds the independent customer website and each dashboard's own manager. The WebPulse platform site, subscriber delivery, custom domains and production activation remain outside this phase.

## Running the fixture

Use Node 24, npm, Chrome, PostgreSQL 17 binaries, PostgREST and the [Phase 1 disposable database prerequisites](PHASE_1.md). The browser harness additionally resolves `playwright-core` and `axe-core` from Node's module path. On the verification host these were installed in an external tools directory. Set `NODE_PATH` to its `node_modules`, `PG_BIN` to the PostgreSQL binary directory, `POSTGREST_BIN` to the local executable and `CHROME_BIN` if Chrome is outside the default path.

Run from a clean checkout without private environment files.

```sh
npm ci --prefer-offline --no-audit --no-fund
npm --workspace=@webpulse/tracker run build
node scripts/test-phase35-postgres.mjs
node scripts/test-status-local.mjs
node scripts/test-status-browser.mjs
node scripts/test-status-browser.mjs community
```

The last two commands start fresh installations on ephemeral loopback ports, create synthetic sessions, serve the site, start isolated Vite workspaces and close them on completion. Pass `public`, `v1` or `v2` to narrow a Cloud run. Screenshots are written to the OS temporary directory as `wp-status-*.png`. The fixture checks the TXT challenge and simulates the worker's authorization and successful completion in local SQL. It performs no external probes. The [worker report](PHASE_2.md) covers DNS and transport fixtures.

## Runtime configuration

| Process | Local example | Purpose |
| --- | --- | --- |
| Cloud API | `WP_STATUS_ENABLED=true` | Opt in only on a disposable Cloud instance. Both the actor's feature and the organization owner's Status policy must allow access. |
| Public gateway | `WP_STATUS_API_ORIGIN=http://127.0.0.1:3000` | Pin the public API upstream. Use an origin without credentials, a path or a trailing slash. |
| Public gateway | `WP_STATUS_SITE_ORIGIN=http://127.0.0.1:5180` | Require the configured host and reject conflicting Origin headers. The standalone process defaults to loopback port 5180. |
| V1 and V2 | `VITE_STATUS_WEB_ORIGIN=http://127.0.0.1:5180` | Build a public link on published pages. Without a configured origin the control shows the relative address. |

For an existing disposable installation, run `npm run start:status-web` with the gateway's two origins. The operator must supply an isolated environment without database or application secrets. The website needs only its public API upstream. Build the website image using `docker build -t wp-status-web:local packages/status-web` or a compatible local builder. The container uses port 5180 and a non-root Node user.

The gateway serves GET and HEAD requests for `/p/:slug` and local assets. It accepts one validated cursor at a time. A public page request only reads `/api/v1/public/status/:slug/site`. No browser cookie, Authorization, Origin or caller-supplied forwarding header is passed upstream. The gateway supplies the connected peer address for API throttling and caps each peer at 90 requests per minute per process. An additional reverse proxy would need a separately reviewed trust boundary. No public host was added to dashboard CORS.

The API uses one stable publication snapshot for branding, visible health, aggregate history and public timelines. The gateway recomputes the document validator after authorization. A failed read cannot reuse cached publication data. The local cap is 4 MiB per upstream document with a 5.5-second deadline. Pages use 50 components, 10 incidents and 20 maintenance windows per response with links to later entries. The logo is a locally generated monogram. No tracking script, login or third-party asset is needed on the public site.

## Evidence from 2026-12-22

- The new website workspace, root scripts, manifests, CI and Docker inventories passed workspace verification. The final image built locally with rootless Buildah 1.42.1 in WSL because Docker was unavailable. Browser execution used Node directly. No registry publication or container deployment was attempted.
- The forward migration `20261222080000_status_website.sql`, matching Cloud bootstrap, shared types and server routes passed 39 static migration checks, 48 disposable PostgreSQL tests and the local PostgREST/Express exercise. The Community bootstrap stayed unchanged.
- V1 and V2 use their own gated lazy routes, layouts and API clients. Shared utilities only perform pure field conversion, URL validation and incident progression. Chrome exercised both customer workflows at 1440 × 900 and 390 × 844, including mobile touch emulation. Checks covered organization isolation, private drafts, logo changes, component visibility, allowed intervals, proof, checks, publication, incident progression, internal-note exclusion, UTC maintenance, slug changes and withdrawal. Disabled-feature and Beta denial checks passed. A separate Community run verified hidden navigation, redirects and API denial.
- The public browser run covered empty, stale, operational and partial-outage states, theme switching, keyboard skip navigation, 30/60/90-day selection, private field exclusion and cached withdrawal. Axe 4.14.1 reported no violations for the selected WCAG 2.0 A/AA and 2.1 AA rules on the tested public layouts in both themes. Automated checks do not establish full accessibility conformance.
- The clean workspace passed environment, CSS, syntax, lint, type checks, tests and builds. V1 passed 31 tests, V2 passed 23, marketing passed 41, tracker passed 21, and the server passed 138 per edition. The final public workspace passed four tests including weighted uptime, inert text, rate limits, origin checks, cookie stripping and fail-closed revalidation. Chrome smoke tests passed login, pricing, documentation and tracker checks at 390 and 1280 pixels.
- Initial runs identified fixture timing and label matching problems, an invalid browser context reuse and a rate-limit collision after changing a busy account to a lower plan. The final fixture waits for rendered navigation, opens a separate anonymous browser context and uses a distinct restricted account. No rate limit was changed.
- npm reported dependency deprecations and blocked two dependency install scripts under its current defaults. No install policy was changed. Existing Vite chunk warnings above 500 kB remained. Repository size budgets passed for all 55 V1, 52 V2 and 64 marketing chunks. Status route JavaScript measured 15.41 kB for V1 and 14.29 kB for V2 before gzip.

No hosted database, production traffic, real DNS ownership, customer account, payment, deployment or live domain was used. Physical mobile devices and browsers other than Chrome were not tested. Production release holds remain in effect.
