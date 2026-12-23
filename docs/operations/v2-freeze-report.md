# WebPulse V2 freeze report

**23 December 2026 • Anonymous access restricted, archive verified, local workflow changes only.** Public GitHub source and remote builds remain. The owner requested no push or PR. The freeze is recorded in a local commit only. No merge, deployment, DNS change, billing change, migration or production data write was made.

## Evidence and acceptance

| Requirement | Result | Evidence |
| --- | --- | --- |
| Recoverable source | Verified | F:\WebPulse-Archive\V2-Beta contains a 1,037-file tracked snapshot, the all-refs bundle, inventories and instructions. All 173 tracked Beta files matched SHA-256 across the working tree, archive and temporary clone. |
| Original branches and commits | Verified | No dedicated V2 branch was found. main, development and both beta-related feature branches are unchanged. All 57 original ref entries plus HEAD were reproduced in a fresh bare repository. |
| Local development | Applied locally | chore/freeze-v2-beta starts from development. Root shortcuts, default builds, tests, CSS checks and full Compose no longer launch or build the Beta app. The standalone browser suite requires --include-beta to start it. |
| GitHub deployment | Disabled and read back | Deploy V2 Beta Dashboard (421793842) is disabled_manually. The orchestrator (421792628) remains disabled_manually. V1, backend, marketing and Release remain active. |
| Vercel automatic deployments | Git disconnected | Both projects report no Git link and no observed deploy hooks. The existing exit 0 hold remains on webpulse-beta. Direct API or CLI deployments by authorized users remain possible. |
| Anonymous application access | Restricted | Both projects report ssoProtection.deploymentType = all. All 77 deployment URLs and 22 aliases were retested after the change. No listed root returned application HTML anonymously. |
| DNS and aliases | Preserved | Same deployment IDs and alias mappings before and after. beta CNAME retained. No other domains changed. |
| V1 and shared infrastructure | Partially verified | Public checks and disposable tests below. No change to packages, shared libraries, Supabase or production workers. |
| Public source confidentiality | Open | Public GitHub repository with one reported fork. Existing refs, history, release sources and external copies remain accessible. No visibility change or historical rewrite authorized. |
| Remote CI and tag packaging | Open | Remote CI still builds V2 and Release can package it on version tags. Keep tags on hold pending review. The local commit does not affect remote runs. |
| Recovery | Verified Git restore | See the [reactivation guide](v2-reactivation-guide.md) for commands, environment checks, isolated release, domain restoration and rollback. No reactivation or deployment attempted. |

## Recovery identity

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

## Local scope and risks

The package remains in npm workspaces to preserve dependencies and the lockfile. Direct workspace commands can still run V2. No tracked IDE launcher was found. The Compose extension preserves the service definition outside services. The frontend Dockerfile retains only the V2 manifest. The deploy workflow was moved byte-for-byte to .github/frozen/deploy-v2.yml.disabled. The orchestrator and tag packaging exclude V2 locally. The existing CI job and aggregate dependency remain, with a pinned Git tree check replacing Beta compilation and artifact upload. Shared API entitlement tests remain active.

The [active architecture](../architecture/v1-active-architecture.md) lists service ownership. No exclusive Beta API, worker, database or storage bucket was established. Keep the shared tracker, API, Supabase RLS and migrations, sessions, Redis, billing hold and webhooks intact. Local marketing and V1 hide the Beta links, tour, gallery, plan copy and translated guidance. Legacy marketing /beta paths now use the normal not-found page. The five original gallery files are retained in packages/marketing/frozen/dashboard-reports, outside the public build. The deployed sites remain unchanged.

The local status site checks four public endpoints on demand. The daily function checks those four plus documentation. The private observer checks seven components. Beta is excluded from new observations, daily cards and signed snapshot presentation. Existing aggregate history stays intact. Previously queued Beta emails are rejected before delivery and the private alert dispatcher skips Beta entries. The shared database and hosted schedules were not changed. The deployed probes may still alert on authentication redirects. Unrelated OpenSpec edits were left intact.

## Verification

- Root workspace and example environment checks, 103-file syntax check, 52 static migrations, tracker build, frontend CSS and diff checks passed. No SQL migration was run against production.
- In the isolated clone, npm ci, lint, 293 tests and the active build passed. No V2 dist was generated. Initial status-worker typechecking exhausted memory. The full retry passed with a 768 MiB Node heap and one V8 pool thread. All 18 acceptance verdict tests passed.
- Workflow and Compose YAML parsed. Both Compose service lists retain marketing and V1 and exclude V2. Docker was absent on Windows and WSL startup returned E_UNEXPECTED. Image builds and container acceptance remain unverified.
- Before and after access changes, app root, /login, /dashboard and marketing returned 200. Anonymous Chrome checks at 390 and 1280 px rendered login and marketing without uncaught page errors or horizontal overflow. The dashboard redirected to login. Tracking and third-party requests were blocked during those checks. Local preview smoke checks rendered both widths. The standalone marketing preview logged connection refusals for /api/v1/meta without its API.
- Production health and tracker-script checks returned 200 before (779 ms, 382 ms) and after (635 ms, 302 ms). These are single samples, with no cold/warm attribution or performance conclusion. CDN /tracker.js returned 200 application/javascript. Projects returned 401 without a session. /api/v1/meta reported billing disabled. The WebSocket handshake succeeded. Engine.IO polling returned 400 before and after, including with the app origin.
- No real customer login, authenticated production analytics, ingestion, purchase, scheduled cleanup, runtime-log review or production database inspection. No claim of full production functionality.
- The V1 production build graph contained 847 modules and zero from web-v2. All 17 disposable Cloud browser phases passed with Beta excluded, including registration, OTP, sign-in, dashboard, project creation, restart, tracking, analytics CSV export, Nano restrictions, Pro billing fixture, password change and logout. Two page views and one event persisted. The 224 layout samples covered seven widths in both themes with zero overflow, network failures or page errors. No hosted checkout ran.

## Remaining decisions

Keep the changes local per owner instruction. Until an approved review reaches the shared branches, remote CI, new version tags and older workflow revisions can still build Beta. Keep deployment holds and do not issue release tags from those definitions. A later approved integration must recheck CI, security, CodeQL and production aliases before any merge or deployment. Do not disable shared Release, monitoring, V1 or marketing workflows to compensate. Protecting Vercel does not make the source local-only.
