# V2 reactivation guide

The 2026-12-23 snapshot predates the freeze. Keep the archive offline and immutable. Use fresh paths on an owner-controlled disk. Never run a restored workflow against production by default.

## Production baseline as of 23 December 2026

The latest release used `main` at `44617cc` for marketing, V1 and the status site. The shared API, daily monitor and protected Beta deployments stayed unchanged. After the fully merged `chore/freeze-v2-beta` branch was deleted, all 27 remaining GitHub branch tips still excluded `packages/web-v2` and `apps/v2`. The three restored branches are included in that count.

Before any approved reactivation, compare the live aliases with the [freeze report](v2-freeze-report.md) and confirm the [deployment holds](../architecture/v1-active-architecture.md#deployment-holds). Repeat the signed-in V1 checks from this release. Verify that `/dashboard` renders four KPI panels and `/dashboard/billing` shows the current plan and plan choices. Both pages passed with no V2 links or requests. Leave checkout and subscriptions untouched.

Recover from the verified local archive in an isolated directory. Checking out a current remote branch or running npm install cannot restore the missing source. All 134 GitHub Actions `v2-dist` artifacts were deleted. Historical Git commits and protected deployments remain. The snapshot contains older automation and monitoring targets. Never publish the archive or restore its entire tree over the active repository.

Both Beta projects require Vercel Authentication and have Git disconnected. The daily monitor v3 omits Beta and blocks its emails. The production registry retains `id = 'v2'` with `enabled = false`. Keep it disabled during private testing.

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

### Legacy source and restored branches

The original bundle includes `018141a`, the PostHog setup commit before the 159-file legacy removal. Inspect it from the reconstructed mirror with `git -C $m ls-tree -r 018141a -- apps/v2`. This legacy tree differs from the 173-file dashboard snapshot used above.

A separate verified bundle at `F:\WebPulse-Archive\Branch-recovery-20261223-08fc733\branches.bundle` preserves the three restored branch tips under `refs/remotes/origin/`. Use `git bundle list-heads` to inspect it. The [restored commits](v2-freeze-report.md) already contain the removal changes. Use the original pre-freeze bundle to recover V2 source. Recover into an isolated repository and keep the original archive intact.

## 2. Validate the recovered snapshot locally

Run these commands only inside the recovered checkout from step 1. They depend on its original workspace manifest and lockfile.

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

Use disposable PostgreSQL and PostgREST with the isolated API. Check /health, /api/v1/meta, session revocation, CSRF, CORS, v2_beta entitlement denial and paid fixture access, project isolation, analytics, SDK ingestion and realtime fallback. Test redirects, sign-out, dashboard selection and mobile layouts. Use the browser acceptance tooling paired with the recovered source. The current suite rejects `--include-beta`. Keep payment tests local. Do not replay migrations or seed hosted data.

## 3. Review integration and deploy privately

1. With reactivation approval, branch from current development. Import only the verified `packages/web-v2` tree from the isolated checkout. For approved reactivation, remove only its root ignore rule and verify the staged file list against the manifest. Keep the legacy path and backup bundle ignored. Reconcile its dependencies with the active lockfile and review the generated lockfile diff. Restore workspace and environment checks, Docker inputs, Compose service and browser acceptance coverage where needed. Check shared API contracts, plans and origins. Keep V1 builds independent.
2. Replace the CI absence check with V2 lint, typecheck, test, build, bundle and browser checks in the same change. Preserve the aggregate CI dependency. Restore `.github/frozen/deploy-v2.yml.disabled` to the active workflow directory only after removing the generic project ID fallback and requiring an isolated environment. Leave release packaging and global holds unchanged unless explicitly approved.
3. Obtain separate push, merge and deployment approvals. Verify CI, security and CodeQL on the exact revision. Review GitHub environment permissions. Re-enable only the reviewed workflow by its current ID. Start with a dry run. Do not reuse an old workflow run.
4. Use an approved isolated Beta project with Vercel Authentication for all deployments. Verify project ID, packages/web-v2 root, Vite, supported Node version, root npm ci, npm run build, dist, SPA fallback and COOP. Compare the scoped variable names with the saved inventory. Deploy a protected preview only after approval. Check anonymous denial and authorized behavior using test accounts. Never point the preview to production data.
5. The pre-freeze webpulse-beta Git link was heyshreee/Web-Pulse-Analytics, main production branch, ignored build command exit 0. Restore this link only with approval and the hold intact. Legacy web-pulse-analytics-beta was already disconnected. Recheck aliases and deployments before and after every operation.

Before restoring public navigation, verify the protected application and the intended availability policy. Review the original marketing redirect handlers, desktop and mobile links, gallery, dashboard tour, all documentation translations, V1 links and both plan catalogs against the snapshot. Move the preserved gallery images back under the marketing public directory only when approved for publication.

## 4. Restore domain access

DNS stayed in place. Verify beta.webpulseanalytics.tech still points to 54bb95b48d89c672.vercel-dns-017.com and the intended protected project. If missing, revalidate the provider target and obtain explicit DNS approval before restoring only the beta CNAME. Coordinate status monitoring. With separate public-release approval, assign the validated deployment and change protection on the intended project only. The previous all_except_custom_domains setting also exposed the short vercel.app alias. Test every alias and old URL anonymously and repeat V1, API, SDK and marketing checks.

## 5. Reactivate monitoring after approved public access

Keep Beta monitoring disabled while anonymous requests redirect to Vercel sign-in. A protected preview does not qualify as a healthy public target.

1. Verify the approved public URL returns the expected Beta shell directly. Record current schedules, enrollment date, history, alert state and queue counts. Preserve existing observations and all five active services.
2. Test restoration of the status site target, rendering, signed snapshot and daily history filters, daily function target and email guard in isolation. Review the private observer, `WP_V2_ORIGIN`, journal validation and dispatcher separately if in use. Test failure and recovery without sending production email.
3. With explicit monitoring approval, coordinate deployment of the reviewed probes with enabling only the existing `v2` row in `public.platform_daily_services`. Changing the registry alone cannot restore probes. Preserve the enrollment date, global settings and both schedules. Reconcile stale alerts before allowing delivery. Never replay the backlog.
4. Confirm the on-demand status list grows from four to five services and the next daily run from five to six. Verify Beta appears once in each list and documentation remains daily only. Check the outbox for unexpected transitions and review how the frozen interval appears in history.

## 6. Roll back

On failure, require Vercel Authentication on all Beta URLs, disconnect Beta Git integration and disable any reactivated Beta deployment workflow. Verify anonymous requests cannot reach the Beta shell after restoring the protected aliases. If monitoring was reactivated, disable only the existing `v2` registry row and restore the reviewed probe exclusions, display filters and delivery guards. Keep history and schedules intact. Verify four on-demand targets, five daily targets and no new Beta alert. Restore only approved Beta aliases. Stop if V1 is affected. Preserve deployments, secrets, database records and DNS.

If source restoration reached a shared branch, prepare a reviewed revert of the reactivation changes. Restore the ignore rule. Verify both V2 paths and the workspace lockfile entries are absent again and the CI absence check passes. Preserve the local archive and Git history.
