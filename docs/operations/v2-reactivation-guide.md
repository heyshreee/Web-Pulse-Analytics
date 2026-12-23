# V2 reactivation guide

The 2026-12-23 snapshot predates the freeze. Keep the archive offline and immutable. Use fresh paths on an owner-controlled disk. Never run a restored workflow against production by default.

## 1. Recover Git and source

Use PowerShell 7 with Git. The bundle contains all local refs at capture, including remote-tracking refs. An ordinary clone alone does not recreate every original ref. Reconstruct a separate bare mirror first.

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$a = 'F:\WebPulse-Archive\V2-Beta'
$b = "$a\git-backup\webpulse-v2-backup.bundle"
$m = 'F:\WebPulse-Recovery\refs.git'
$w = 'F:\WebPulse-Recovery\review'
$sha = 'dc5f36729843fa29ee53bbd25b65402f49dcae5f'
if ((Test-Path $m) -or (Test-Path $w)) { throw 'Choose unused paths' }
if ((Get-FileHash $b).Hash -ne '5818FEA554244EB77761A264591266D634CA510E37FA1E97CDCA5E2F76F16AD7') { throw 'Bundle mismatch' }
git init --bare $m
git -C $m bundle verify $b
git -C $m fetch $b '+refs/*:refs/*'
git -C $m symbolic-ref HEAD refs/heads/main
git -C $m fsck --full
if (Compare-Object (Get-Content "$a\git-backup\refs.txt") (git -C $m show-ref --head)) { throw 'Ref mismatch' }
git clone --no-local --branch main $m $w
Set-Location $w
if ((git rev-parse HEAD) -ne $sha) { throw 'Unexpected revision' }
if ((git ls-files packages/web-v2).Count -ne 173) { throw 'Unexpected tree' }
foreach ($row in (Import-Csv "$a\documentation\v2-files.csv")) {
  if ((Get-FileHash $row.path).Hash -ne $row.sha256) { throw $row.path }
}
git switch -c review/v2-recovery
```

If Git recovery fails, stop and preserve the evidence. The source directory contains a separate tracked snapshot including the lockfile. The legacy deployment used apps/v2 at 6b995c35352ef14fa7313bcd5abdcf3e388ea94d. Inspect that revision separately if needed. Never overwrite main or force-push a mirror.

## 2. Validate locally

Use Node 24 and npm 10 or newer. Review dependency advisories and install scripts first. Restore names from environment-reference and the two project inventories in deployment-config. Retrieve values from authorized stores only. Never put server keys into Vite. Check VITE_API_URL, VITE_MARKETING_URL and VITE_V1_APP_URL plus the deployment guard's VITE_V2_APP_URL and VITE_CDN_URL. Match VITE_APP_URL, VITE_SOCKET_URL, VITE_ENABLE_SOCKET and VITE_GOOGLE_CLIENT_ID to the isolated environment. Use BACKEND_URL for the local proxy. Do not assume legacy Razorpay settings still apply.

```powershell
npm ci
node scripts/verify-workspace.js
node scripts/check-env.js --mode=example
npm --workspace=@webpulse/tracker run build
npm --workspace=webpulse-v2 run lint
npm --workspace=webpulse-v2 run typecheck
npm --workspace=webpulse-v2 test
npm --workspace=webpulse-v2 run build
npm --workspace=webpulse-v2 run dev -- --host 127.0.0.1 --port 5175
```

Use disposable PostgreSQL and PostgREST with the isolated API. Check /health, /api/v1/meta, session revocation, CSRF, CORS, v2_beta entitlement denial and paid fixture access, project isolation, analytics, SDK ingestion and realtime fallback. Test redirects, sign-out, dashboard selection and mobile layouts. Run the browser acceptance script with --include-beta on the freeze tooling. Keep payment tests local. Do not replay migrations or seed hosted data.

## 3. Review integration and deploy privately

1. With reactivation approval, branch from current development. Compare the reviewed V2 package against the archived tree. Reconcile API, shared types, plans, lockfile and origins. Review each freeze change individually. Keep V1 builds independent.
2. Restore the dedicated CI job and its required aggregate check from the snapshot after review. Move .github/frozen/deploy-v2.yml.disabled back to .github/workflows/deploy-v2.yml only after removing the generic project ID fallback and requiring an isolated environment. Compare the archived deploy.yml, release.yml, Compose, Dockerfile, root commands and acceptance hooks. Restore only intended Beta routes. Keep tag releases and global deployment holds closed by default.
3. Obtain separate push, merge and deployment approvals. Verify CI, security and CodeQL on the exact revision. Review GitHub environment permissions. Re-enable only the reviewed workflow by its current ID. Start with a dry run. Do not reuse an old workflow run.
4. Use an approved isolated Beta project with Vercel Authentication for all deployments. Verify project ID, packages/web-v2 root, Vite, supported Node version, root npm ci, npm run build, dist, SPA fallback and COOP. Compare the scoped variable names with the saved inventory. Deploy a protected preview only after approval. Check anonymous denial and authorized behavior using test accounts. Never point the preview to production data.
5. The pre-freeze webpulse-beta Git link was heyshreee/Web-Pulse-Analytics, main production branch, ignored build command exit 0. Restore this link only with approval and the hold intact. Legacy web-pulse-analytics-beta was already disconnected. Recheck aliases and deployments before and after every operation.

Before restoring public navigation, verify the protected application and the intended availability policy. Review the original marketing redirect handlers, desktop and mobile links, gallery, dashboard tour, all documentation translations, V1 links and both plan catalogs against the snapshot. Move the preserved gallery images back under the marketing public directory only when approved for publication.

Restore monitoring only once the monitored endpoint is expected to return the application. Review the status-web public targets, signed snapshot and daily history filters, worker registry, WP_V2_ORIGIN, journal validation, daily function targets and email policy together. Reconcile old pending alerts before enabling delivery. Test with an isolated incident and recovery. Never replay an old backlog blindly.

## 4. Restore domain access and roll back

DNS stayed in place. Verify beta.webpulseanalytics.tech still points to 54bb95b48d89c672.vercel-dns-017.com and the intended protected project. If missing, revalidate the provider target and obtain explicit DNS approval before restoring only the beta CNAME. Coordinate status monitoring. With separate public-release approval, assign the validated deployment and change protection on the intended project only. The previous all_except_custom_domains setting also exposed the short vercel.app alias. Test every alias and old URL anonymously and repeat V1, API, SDK and marketing checks.

On failure, require all-URL authentication again, disconnect the new Beta Git link, disable only Beta deployment automation and restore the last approved protected alias mapping. Recheck anonymous GETs against the inventory. Preserve deployments, secrets, history, database and DNS. Stop if V1 is affected.
