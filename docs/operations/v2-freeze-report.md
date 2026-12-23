# WebPulse V2 removal and production freeze report

**23 December 2026 — All 27 remaining GitHub branch tips exclude V2 source.** Marketing, V1 and the status site serve [main at 44617cc](https://github.com/heyshreee/Web-Pulse-Analytics/commit/44617cc538cc701cf25bb2cdf0730d981b50fc8d). The local archive is verified. All 134 GitHub Actions artifacts named `v2-dist` were deleted. Historical Git revisions and protected deployments still contain V2.

## Production rollout

[PR #184](https://github.com/heyshreee/Web-Pulse-Analytics/pull/184) and [PR #185](https://github.com/heyshreee/Web-Pulse-Analytics/pull/185) first froze Beta at `2cd8c59`. The initial rollout removed public navigation and probes. The signed-in dashboard and billing checks took place during that rollout.

[PR #186](https://github.com/heyshreee/Web-Pulse-Analytics/pull/186) updated the freeze documentation. Removal commits reached 25 feature branches. [PR #187](https://github.com/heyshreee/Web-Pulse-Analytics/pull/187) removed the workspace from development at `34e89cc`. [PR #188](https://github.com/heyshreee/Web-Pulse-Analytics/pull/188) removed all 173 tracked workspace files from main at `7afe9d6`. The remaining branch used an older directory layout.

[Commit e46919f](https://github.com/heyshreee/Web-Pulse-Analytics/commit/e46919fb608e543a8854db34b9c94270f06cc46a) removed 159 tracked files under `apps/v2` from `posthog/wizard-01a23115f207` and retired its V2 build, artifact, deployment and dependency jobs. Both remaining frontend builds and 63 tests passed on that branch. This cleanup did not deploy anything.

Three temporarily deleted branches were restored at the exact commits saved in the local recovery bundle. The other 25 tips stayed unchanged. The audit at that point covered 28 GitHub branches.

| Restored branch | Verified commit |
| --- | --- |
| `codex/drain-postgres-tests` | `08fc733` |
| `feat/dual-deployment-phase1-config` | `109dcf3` |
| `posthog/wizard-01a23115f207` | `e46919f` |

[PR #189](https://github.com/heyshreee/Web-Pulse-Analytics/pull/189) added the updated freeze documents and ignore rules to `development` at `b46549f`. [PR #190](https://github.com/heyshreee/Web-Pulse-Analytics/pull/190) brought those four files to `main` at `44617cc`. All 13 merge checks passed, including [CI](https://github.com/heyshreee/Web-Pulse-Analytics/actions/runs/51288489889), [Security](https://github.com/heyshreee/Web-Pulse-Analytics/actions/runs/51288489819) and [CodeQL](https://github.com/heyshreee/Web-Pulse-Analytics/actions/runs/51288489980).

Deleting the fully merged `chore/freeze-v2-beta` branch locally and on GitHub reduced the remote count to 27. All three restored branches remain. A fresh scan found no `packages/web-v2` directory, legacy `apps/v2` directory or package named `webpulse-v2` on any of the 27 tips.

## Latest production deployment

Automatic deployment holds stayed active. Vercel canceled the three automatic builds after the merge. A separately approved manual rollout staged and promoted only marketing, V1 and the status site from `44617cc`.

| Target | Serving revision | Production verification |
| --- | --- | --- |
| Marketing, docs and CDN | `dpl_4rmJLcUbRqb4UWxkF5DZ29y4FVVY` | Desktop and mobile showed only the V1 tour. `/beta/login` rendered “Page not found”. The CDN tracker SHA-256 was unchanged. |
| V1 | `dpl_Br8Uw313azWq57BBFGEJ8yqJNWAh` | Login and registration rendered on desktop and mobile. The authenticated checks below passed on this build. |
| Status site | `dpl_G8tMdBuuMc1R7EUYcR3jTJDzrmtu` | All four on-demand checks were operational. Daily history showed five services and excluded Beta. |
| Supabase `platform-daily-monitor` | Version 3 from the initial freeze | Unchanged during this release. The scheduled run is tracked separately below. |

### Authenticated V1 verification

In a signed-in production session, `/dashboard` rendered four KPI panels. `/dashboard/billing` showed the current plan and available plan choices. Neither page displayed V2 references, linked to V2 or sent V2 requests. No checkout, payment or plan change was attempted.

## Evidence and acceptance

| Requirement | Result | Evidence |
| --- | --- | --- |
| Recoverable source | Verified | F:\WebPulse-Archive\V2-Beta contains a 1,037-file tracked snapshot, the all-refs bundle, inventories and instructions. All 173 tracked Beta files matched SHA-256 across the working tree, archive and temporary clone. |
| Original branches and commits | Verified at capture | All 57 original ref entries plus HEAD were reproduced in a fresh bare repository before the merges. |
| Workspace removal | Verified | Nine active workspaces remain. The V2 manifest, lockfile entries, Docker inputs and Compose definition are gone. The browser suite rejects `--include-beta`. |
| GitHub deployment | Held | The V2 workflow (421793842) was disabled and archived outside active workflows. Deploy Orchestrator (421792628) remains manually disabled. |
| Vercel automatic deployments | Git disconnected | Both projects report no Git link and no observed deploy hooks. The existing exit 0 hold remains on webpulse-beta. Direct API or CLI deployments by authorized users remain possible. |
| Anonymous application access | Restricted | Both projects report ssoProtection.deploymentType = all. All 77 deployment URLs and 22 aliases were retested after the change. No listed root returned application HTML anonymously. |
| DNS and aliases | Verified | Only marketing, V1 and status aliases moved. The API stayed on `dpl_4L38q8z4ebQT28uhrodX65BrFyQY`. Beta DNS and serving deployments stayed unchanged. |
| Shared infrastructure | Preserved | The latest rollout left the shared API, database, billing configuration, private worker, daily function and monitoring registry unchanged. The earlier registry change is recorded below. |
| Remote retention | Copies remain | Branch-tip deletion preserves older Git objects. See the inventory below. |
| CI and release | Verified | CI requires the V2 path and both workspace lockfile entries to be absent. Release packaging excludes V2. |
| Recovery | Verified Git restore | See the [reactivation guide](v2-reactivation-guide.md). V2 remains protected and inactive. |

## Recovery identity at archive capture, before the merges

- Origin https://github.com/heyshreee/Web-Pulse-Analytics. No local or advertised tags at capture. All 27 remote branch tips matched their tracking refs.
- main dc5f36729843fa29ee53bbd25b65402f49dcae5f and development 3606abc285ad0937b7559ed7c26978c538e64fe0 had identical file trees. Latest main commit touching packages/web-v2 was 26fd5aa9232fe8aba93b05f8f0d35c5fa1abc320. V2 Git tree 6dff4655ccb3ec0b366d0adfa8df559f0db3c58b.
- The archive records `codex/beta-preview` at `d314207` and `codex/beta-project-selection` at `e574ce3`. Both branches subsequently received removal commits.
- git-backup/webpulse-v2-backup.bundle SHA-256 `5818FEA554244EB77761A264591266D634CA510E37FA1E97CDCA5E2F76F16AD7`. git bundle verify reported complete history. A normal clone restored main and passed fsck with two dangling commits. Fetching all refs into a second bare repository reproduced the full ref manifest and passed fsck.
- The archive includes package-lock.json, manifests, templates and historical Git contents. Ignored live env files, dependency installations, build caches, generated output and logs were excluded. No credential values were exported from providers. Treat Git history as sensitive. This is a same-disk backup with no verified off-device redundancy.

## External configuration

Both disconnected Beta projects retain the legacy root setting `packages/web-v2`. Current branches cannot build that path. The existing deployments require [Vercel Authentication for All Deployments](https://vercel.com/docs/deployment-protection#all-deployments).

| Project | Serving deployment and metadata commit | Git and environment |
| --- | --- | --- |
| webpulse-beta | dpl_BvTX1Rcbp1dX5X26azs2kfNdDctd at 225ae76ad8677c03296d1c9c8041ff6f8ec38a5d | GitHub main disconnected. 26 scoped entries retained. |
| web-pulse-analytics-beta | dpl_3pCBNyWhZVjKk5hn2DMkNCUCF8zz at 6b995c35352ef14fa7313bcd5abdcf3e388ea94d | Already disconnected. 16 scoped entries retained. Legacy commit used apps/v2. |

Anonymous GET / returned the Beta shell on beta.webpulseanalytics.tech, webpulse-beta.vercel.app and web-pulse-analytics-beta.vercel.app before the change. Each now returns 302 to vercel.com/sso-api, including /login and /dashboard. All 77 direct deployments (23 previews) and nine aliases redirect to sign-in. Thirteen legacy aliases return 410 Gone. The check covered the complete returned inventory, without credentials or bypass tokens. Authorized access, unlisted copies and previously downloaded assets remain outside this test.

The resolver reported beta CNAME 54bb95b48d89c672.vercel-dns-017.com with TTL 60 seconds, nameservers ns1–ns4.dns.host and SOA contact support.cloudns.net. This indicates ClouDNS infrastructure. The managing reseller or account is unconfirmed. Protection at Vercel leaves the DNS record usable for recovery.

The private archive contains documentation/audit.md, references.txt and v2-files.csv, deployment-config/verified-urls.csv and before/after JSON, plus environment-reference with names and scopes only. The project API target field can reference a canceled or failed attempt. Use alias mappings for the serving IDs.

## Freeze boundaries

The recovery copy is under `F:\WebPulse-Archive\V2-Beta`. All 173 V2 files in its source snapshot matched the SHA-256 inventory on recheck. All 1,037 snapshot files matched the archived commit. The bundle digest and reference inventory also matched.

### Remote inventory on 23 December 2026

- The public repository retains pre-removal commits and pull request refs, including #184 and #185. GitHub reports one fork. Its contents were not verified. No tags or releases were listed.
- The GitHub Actions inventory went from 134 `v2-dist` artifacts to zero. The follow-up scan accounted for all 628 unrelated artifact IDs. Deleting compiled outputs preserved Git history.
- The protected deployments above and the Beta DNS record remain. Access restrictions do not erase deployed copies.
- The archived workflow in `.github/frozen/` and compatibility references remain in the repository. Removing a branch directory does not guarantee exclusive local custody.

The [active architecture](../architecture/v1-active-architecture.md) describes shared services and deployment holds. Marketing and V1 hide Beta links, tours, plan copy and translated guidance. The five original gallery images remain in `packages/marketing/frozen/dashboard-reports` outside the public build. Shared domain constants and API entitlements remain available for recovery.

The root `.gitignore` excludes both retired source paths and a root-level `webpulse-v2-backup.bundle` from ordinary staging. Ignore rules do not erase historical copies.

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
