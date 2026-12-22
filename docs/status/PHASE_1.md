# WebPulse Status • Phase 1 local foundation

The Cloud API stores configuration and supports manual publication. Monitoring, subscriber delivery, public hosting, dashboard integration and platform operations remain future phases. The [architecture](ARCHITECTURE.md) describes those future contracts. The [Phase 0 audit](IMPLEMENTATION_AUDIT.md) records the starting revision.

## Run the disposable checks

Use Node 24 and a checkout with installed workspace dependencies. Build the tracker first. The standalone checks require PostgreSQL 17 binaries, the Node `pg` package and, for the HTTP exercise, a local PostgREST binary. Set `PG_BIN` to the directory containing `initdb` and `pg_ctl`, `NODE_PATH` to the external directory containing `pg` if needed, and `POSTGREST_BIN` to the executable. The harness creates a private temporary database and binds to loopback. No hosted URL, production key, migration command or running API is needed.

```sh
npm --workspace=@webpulse/tracker run build
npm run check:migrations
node scripts/test-phase35-postgres.mjs
node scripts/test-status-local.mjs
node --test packages/server/tests/status.test.js
```

[Database tests](../../scripts/acceptance/status-schema.mjs) compare Cloud installations, reject direct browser roles and exercise a queued edit during membership removal. The [HTTP exercise](../../scripts/test-status-local.mjs) creates its own sessions and calls Express through a real PostgREST connection. It uses fixture-only quotas. The server test uses a local data stub for session states and exercises the actual middleware.

## Gates and ownership

- `CLOUD_MODE=true` and `WP_STATUS_ENABLED=true` must both be present. Disabled routes return 404. Leave the flag unset outside isolated development. No plan includes Status by default.
- Private routes use the existing session, dashboard IP limit, plan limit, surface access and `requireFeature('status_pages')`. For cookie writes include `X-Requested-With: XMLHttpRequest`. Pass JSON bodies with exact fields. IDs are UUIDs. Session identity determines the actor.
- The fixture grants the actor and organization owner `custom_limits.features.status_pages = true`. The owner's `custom_limits.status` contains `{"pages":3,"monitors":1,"minInterval":60}` in the HTTP test. These numbers exercise quota boundaries and carry no pricing commitment. Missing budgets fail closed on creation.
- Active owners and admins manage resources. Active members and viewers can read page and component summaries. Pending, removed and unrelated users cannot retrieve resources by ID. Project membership has no bearing on Status.
- Management requests resolve the parent page and organization, lock the organization, recheck current membership, then lock the page. The write and its audit record share one transaction. Only the action and resource, actor and page IDs enter the audit trail. Private responses use `private, no-store`.

## Private API

All paths below follow `/api/v1/status`. Successful responses contain `success` and `data`. Creation returns 201. Request fields use camel case and stored response fields use snake case. PATCH accepts a nonempty subset of editable fields.

| Operation | Path | Input and behavior |
| --- | --- | --- |
| GET, POST | `/pages` | GET requires `?organizationId=<uuid>`. POST requires `organizationId`, `name`, `slug` and accepts a six-digit hex `color`. New pages are drafts. |
| GET, PATCH, DELETE | `/pages/:id` | Edit name, slug or color. DELETE archives and withdraws the page, reserving its slug. |
| POST | `/pages/:id/publish`, `/pages/:id/unpublish` | No body. Publication revisions advance on changes. |
| GET, POST | `/pages/:id/components` | Create with `name`, optional `position` and `visible` (default false). |
| GET, PATCH, DELETE | `/components/:id` | Referenced components cannot be deleted. |
| GET | `/pages/:id/monitors` | Manager-only configuration. |
| POST | `/monitors` | Require `componentId`, `targetUrl` and `intervalSeconds` (30, 60 or 300 subject to the owner's minimum). Optional `expectedCode` (100–599) and `timeoutMs` (500–10000). |
| GET, PATCH, DELETE | `/monitors/:id` | The parent is immutable. Target edits invalidate proof. Only lowercase HTTP(S) schemes and DNS hostnames without user info, explicit ports, query or fragment are accepted. |
| POST | `/monitors/:id/verify` | Issue a fresh one-hour challenge. Expired challenges are suppressed. No proof is accepted here and the database enforces disabled monitors. Actual DNS proof and safe probes belong to Phase 2. |
| GET | `/pages/:id/incidents` | Manual incident list. |
| POST | `/incidents` | Require `pageId`, `title`, `severity` (minor, major or critical) and 1–50 unique same-page `componentIds`. Optional `visible` defaults to false. |
| GET, PATCH | `/incidents/:id` | Detail includes sequenced updates. Edit title, severity, links, visibility or advance state one step through investigating → identified → monitoring → resolved. Server records start and resolution. |
| POST | `/incidents/:id/updates` | Provide `message`, `internalNote` or both. A visible update requires a message. Notes always stay private. |
| GET, POST | `/pages/:id/maintenance` | Create with `title`, `componentIds`, `startsAt`, `endsAt` and optional `visible`. UTC ISO timestamps end in Z, with optional three-digit milliseconds. End must follow start. |
| PATCH, DELETE | `/maintenance/:id` | Edit those fields or remove a window. |

The HTTP fixture sends this draft body to POST `/api/v1/status/pages`, substituting its local organization UUID.

```json
{"organizationId":"<organization UUID>","name":"Services","slug":"example"}
```

The test checks the returned ID, draft visibility and revision change after renaming the page to Service health. Posting the same slug again returns 409. New Status errors use `{success:false,error,code}`. Invalid requests return 400, insufficient roles 403, absent or foreign resources 404, quota or state conflicts 409 and unavailable storage 503. Existing session, CSRF and rate middleware retain their own response contracts.

## Public API

GET `/api/v1/public/status/:slug` supplies the summary. The test publishes the renamed page with one resolved public incident and no observations. The verified response is

```json
{"success":true,"data":{"name":"Service health","slug":"example","color":null,"status":"unknown","last_observation_at":null}}
```

Active public incidents determine major outage, partial outage or degradation by severity. Active maintenance takes precedence over unknown. Without probe results no operational claim is possible.

- Append `/components`, `/incidents` or `/maintenance`. Use `?limit=25` and the previous response's `data.next_cursor` as `cursor`. Limits are 1–100. A cursor must identify a currently visible item on the same page and section. The response includes `data.items`.
- Incident history includes active incidents and the last 90 days of resolutions, with the most recent 100 approved updates per incident in chronological order. Maintenance includes windows intersecting the previous or next 90 days. Start is inclusive and end exclusive.
- `/history` returns `{"success":true,"data":{"items":[],"next_cursor":null}}` until Phase 2 adds measurements.
- An event linked to any hidden component is excluded from both history and the summary. Private revisions, notes, raw targets, job state and internal update sequence numbers never enter the projection.
- Every read checks current publication and owner entitlement. Public responses require revalidation. Conditional requests use an ETag over public JSON only. An unchanged page can return 304. A withdrawn or renamed page returns 404 even with the prior tag. The public limit is 120 requests per IP per minute.

## Database and rollback

Apply these additions in order only in an isolated upgrade fixture after `20261220180000_cloud_organizations.sql`. Fresh Cloud uses the mirrored bootstrap. Community has no Status objects.

1. [Pages, components, access and audit](../../supabase/migrations/20261222060000_status_pages.sql)
2. [Monitor configuration and challenges](../../supabase/migrations/20261222060100_status_monitors.sql)
3. [Incidents, updates, maintenance and component links](../../supabase/migrations/20261222060200_status_operations.sql)
4. [Published projection](../../supabase/migrations/20261222060300_status_publication.sql)

Each table enables RLS with a service-only policy. Browser roles lack table and RPC grants. Server-only invoker functions pin the search path. The database service role remains privileged, so operations still enforce membership. Removing an organization cascades through its Status data. Archiving a page preserves records and blocks subsequent access.

To roll back locally, unset the feature flag and restart the API. Revert to the prior application build while retaining the additive tables. Do not delete organizations or drop tables to roll back. Rehearse forward fixes against disposable data. Production actions remain subject to [separate release gates](ARCHITECTURE.md#verification-and-release-gates).

## Phase exit evidence

Local branch `feature/webpulse-status` started at `5f161991a829ced595205ec5052348e9fe9d130a`. Changes are confined to the Status module, v1 router and Cloud entitlement policy, server tests, disposable fixtures and permission checks, the four migrations and Cloud bootstrap, shared types and their tests, documentation and OpenSpec progress.

| Local check | Result |
| --- | --- |
| Root workspace, example environment, CSS, server syntax, migration checks and tracker build | Passed. 98 server files and 33 migrations checked. |
| Workspace lint, typecheck and builds | Passed after fixing an unused fixture parameter. Also passed TypeScript 5.9.3 with library checking enabled for shared types. |
| Workspace tests on Node 24.19.0 | 282 passed across marketing (41), server (138), tracker (21), V1 (31), V2 (23), constants (6), types (5) and utilities (17). Server rerun with Cloud enabled passed all 138. |
| PostgreSQL 17.12 | 48 tests passed. Fresh and upgraded Cloud have matching Status columns and function definitions. Community has neither. Coverage includes grants, revocation while queued, constraints, cascades, existing sessions and usage. |
| Local PostgREST 16.8 and Express | Passed. A fresh installation initially caught an invalid SQL delimiter, fixed before the final runs. Checked pending and revoked access, monitor quota races, challenge rotation, concurrent incident updates, privacy, expired access, cache revalidation, archive and public throttling. |
| Browser and bundle checks | Headless Chrome passed V1/V2 login and marketing pricing and docs smoke checks at 390 and 1280 px. Both dashboards retained the baseline Vite chunk-size warning. All three bundle budgets passed. |

No live requests to monitored targets, production changes, preview, distributed Docker acceptance or hosted CI runs were performed. These checks exercise the backend locally. They do not establish production capacity, DNS control, probe safety, dashboard CRUD or independent outage reporting. Tasks from Phase 2 onward remain open.
