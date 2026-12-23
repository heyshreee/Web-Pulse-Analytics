# WebPulse V2 freeze report

**23 December 2026 — V2 Beta is frozen in production.** Marketing, V1 and uptime monitoring run the freeze from [main at 2cd8c59](https://github.com/heyshreee/Web-Pulse-Analytics/commit/2cd8c59cda13d17ef108c4c56304efdf26fcc7d8). The shared API and both protected Beta deployments stayed in place.

## Production rollout

[PR #184](https://github.com/heyshreee/Web-Pulse-Analytics/pull/184) merged into development at `72dc745`. [PR #185](https://github.com/heyshreee/Web-Pulse-Analytics/pull/185) merged into main at `2cd8c59`. All 13 checks passed on each merge commit, including CI, Security and CodeQL. Neither merge deployed production. The separately approved rollout changed only these targets.

| Target | Serving revision | Production verification |
| --- | --- | --- |
| Marketing, docs and CDN | `dpl_5psHGDjDsRohRSAPbzaNSugQ7eBM` | Desktop and mobile showed the V1 tour only. Legacy Beta routes rendered the not-found page. The tracker matched its previous SHA-256 digest. |
| V1 | `dpl_5i2r7hce4s46AATU7kbKcnKWeDqb` | Authenticated dashboard and billing loaded four KPI panels and plan options respectively. Neither page showed Beta links or made Beta requests. No payment was attempted. |
| Status site | `dpl_3AZ4781xLQe8SqNqyoWf8VtN9cEy` | Four live checks were operational. The daily history section listed five services and excluded Beta. |
| Supabase `platform-daily-monitor` | Version 3 | Downloaded source matched main. A read-only test of the five public probes returned operational for each. |

## Evidence and acceptance

| Requirement | Result | Evidence |
| --- | --- | --- |
| Recoverable source | Verified | F:\WebPulse-Archive\V2-Beta contains a 1,037-file tracked snapshot, the all-refs bundle, inventories and instructions. All 173 tracked Beta files matched SHA-256 across the working tree, archive and temporary clone. |
| Original branches and commits | Verified at capture | All 57 original ref entries plus HEAD were reproduced in a fresh bare repository before the merges. |
| Development defaults | Applied on both branches | Root tasks, CSS checks and full Compose exclude V2. Browser acceptance requires `--include-beta` to start it. |
| GitHub deployment | Held | The V2 workflow (421793842) was disabled and archived outside active workflows. Deploy Orchestrator (421792628) remains manually disabled. |
| Vercel automatic deployments | Git disconnected | Both projects report no Git link and no observed deploy hooks. The existing exit 0 hold remains on webpulse-beta. Direct API or CLI deployments by authorized users remain possible. |
| Anonymous application access | Restricted | Both projects report ssoProtection.deploymentType = all. All 77 deployment URLs and 22 aliases were retested after the change. No listed root returned application HTML anonymously. |
| DNS and aliases | Verified | Only marketing, V1 and status aliases moved. The API stayed on `dpl_4L38q8z4ebQT28uhrodX65BrFyQY`. Beta DNS and serving deployments stayed unchanged. |
| Shared infrastructure | Preserved | No backend release, migration, billing change or private worker deployment. The monitoring function and one monitoring registry flag changed. |
| Public source confidentiality | Open | Public GitHub repository with one reported fork. Existing refs, history, release sources and external copies remain accessible. No visibility change or historical rewrite authorized. |
| Remote CI and tag packaging | Frozen | CI checks the pinned V2 tree. The release workflow omits the V2 build and archive. |
| Recovery | Verified Git restore | See the [reactivation guide](v2-reactivation-guide.md). V2 remains protected and inactive. |

## Recovery identity at archive capture, before the merges

- Origin https://github.com/heyshreee/Web-Pulse-Analytics. No local or advertised tags at capture. All 27 remote branch tips matched their tracking refs.
- main dc5f36729843fa29ee53bbd25b65402f49dcae5f and development 3606abc285ad0937b7559ed7c26978c538e64fe0 had identical file trees. Latest main commit touching packages/web-v2 was 26fd5aa9232fe8aba93b05f8f0d35c5fa1abc320. V2 Git tree 6dff4655ccb3ec0b366d0adfa8df559f0db3c58b.
- codex/beta-preview d314207263ef1c41a24b89e46a5cc47c06e6b37f and codex/beta-project-selection e574ce3a765cedf40814fadf699e5d255b1d09ee remain intact.
- git-backup/webpulse-v2-backup.bundle SHA-256 `5818FEA554244EB77761A264591266D634CA510E37FA1E97CDCA5E2F76F16AD7`. git bundle verify reported complete history. A normal clone restored main and passed fsck with two dangling commits. Fetching all refs into a second bare repository reproduced the full ref manifest and passed fsck.
- The archive includes package-lock.json, manifests, templates and historical Git contents. Ignored live env files, dependency installations, build caches, generated output and logs were excluded. No credential values were exported from providers. Treat Git history as sensitive. This is a same-disk backup with no verified off-device redundancy.

## External configuration

Both projects use packages/web-v2, Vite, Node 26.x and no project command overrides. The checked-in configuration runs cd ../.. && npm ci followed by npm run build and serves dist with SPA fallback and COOP. Before the change, Standard Protection excluded production domains. The approved change applied [Vercel Authentication for All Deployments](https://vercel.com/docs/deployment-protection#all-deployments) to each Beta project individually.

| Project | Serving deployment and metadata commit | Git and environment |
| --- | --- | --- |
| webpulse-beta | dpl_BvTX1Rcbp1dX5X26azs2kfNdDctd at 225ae76ad8677c03296d1c9c8041ff6f8ec38a5d | GitHub main disconnected. 26 scoped entries retained. |
| web-pulse-analytics-beta | dpl_3pCBNyWhZVjKk5hn2DMkNCUCF8zz at 6b995c35352ef14fa7313bcd5abdcf3e388ea94d | Already disconnected. 16 scoped entries retained. Legacy commit used apps/v2. |

Anonymous GET / returned the Beta shell on beta.webpulseanalytics.tech, webpulse-beta.vercel.app and web-pulse-analytics-beta.vercel.app before the change. Each now returns 302 to vercel.com/sso-api, including /login and /dashboard. All 77 direct deployments (23 previews) and nine aliases redirect to sign-in. Thirteen legacy aliases return 410 Gone. The check covered the complete returned inventory, without credentials or bypass tokens. Authorized access, unlisted copies and previously downloaded assets remain outside this test.

The resolver reported beta CNAME 54bb95b48d89c672.vercel-dns-017.com with TTL 60 seconds, nameservers ns1–ns4.dns.host and SOA contact support.cloudns.net. This indicates ClouDNS infrastructure. The managing reseller or account is unconfirmed. Protection at Vercel leaves the DNS record usable for recovery.

The private archive contains documentation/audit.md, references.txt and v2-files.csv, deployment-config/verified-urls.csv and before/after JSON, plus environment-reference with names and scopes only. The project API target field can reference a canceled or failed attempt. Use alias mappings for the serving IDs.

## Freeze boundaries

V2 remains in npm workspaces for dependency resolution and explicit recovery commands. Compose keeps its definition outside active services. The frontend image retains only its manifest. The original workflow is preserved at `.github/frozen/deploy-v2.yml.disabled`. CI checks the V2 tree hash instead of compiling or uploading Beta. Shared API entitlement tests remain active.

The [active architecture](../architecture/v1-active-architecture.md) describes shared services and deployment holds. Marketing and V1 hide Beta links, tours, plan copy and translated guidance. The five original gallery images remain in `packages/marketing/frozen/dashboard-reports` outside the public build. Shared domain constants and API entitlements remain available for recovery.

## Monitoring and alert evidence

The daily function excludes V2 from its target list and rejects queued Beta transitions before email delivery. The status site filters older snapshots and daily cards. The private observer source excludes Beta and its dispatcher skips old Beta entries. This rollout did not verify a running private observer.

A separate production update set only `public.platform_daily_services.enabled` to `false` for `id = 'v2'`. Readback confirmed the other five rows stayed enabled. The original enrollment date and one historical Beta observation remained. Checks, runs, alert state, outbox, global configuration and cron definitions matched their pre-update values.

## Earlier checks before the production rollout

- Root workspace and example environment checks, 103-file syntax check, 52 static migrations, tracker build, frontend CSS and diff checks passed. No SQL migration was run against production.
- In the isolated clone, npm ci, lint, 293 tests and the active build passed. No V2 dist was generated. Initial status-worker typechecking exhausted memory. The full retry passed with a 768 MiB Node heap and one V8 pool thread. All 18 acceptance verdict tests passed.
- Both Compose profiles excluded Beta. Docker was unavailable locally. The subsequent GitHub CI runs passed container smoke tests and two-node Community and Cloud acceptance.
- Before and after access changes, app root, /login, /dashboard and marketing returned 200. Anonymous Chrome checks at 390 and 1280 px rendered login and marketing without uncaught page errors or horizontal overflow. The dashboard redirected to login. Tracking and third-party requests were blocked during those checks. Local preview smoke checks rendered both widths. The standalone marketing preview logged connection refusals for /api/v1/meta without its API.
- Production health and tracker-script checks returned 200 before (779 ms, 382 ms) and after (635 ms, 302 ms). These are single samples, with no cold/warm attribution or performance conclusion. CDN /tracker.js returned 200 application/javascript. Projects returned 401 without a session. /api/v1/meta reported billing disabled. The WebSocket handshake succeeded. Engine.IO polling returned 400 before and after, including with the app origin.
- The initial anonymous audit did not cover authenticated pages. The later signed-in checks are recorded above. No production purchase, test ingestion or manual scheduled run was performed.
- The V1 production build graph contained 847 modules and zero from web-v2. All 17 disposable Cloud browser phases passed with Beta excluded, including registration, OTP, sign-in, dashboard, project creation, restart, tracking, analytics CSV export, Nano restrictions, Pro billing fixture, password change and logout. Two page views and one event persisted. The 224 layout samples covered seven widths in both themes with zero overflow, network failures or page errors. No hosted checkout ran.

## Pending scheduled verification

The audit found no open or queued alerts. The first scheduled run after the registry change is due at 00:00 IST on 24 December 2026 (18:30 UTC on 23 December). Its outcome is pending. Confirm a completed run with five expected observations, no V2 observation and no false alert in the outbox. The read-only probe test cannot establish the scheduled result.
