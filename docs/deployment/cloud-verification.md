# Cloud Edition Verification

**Date:** 20 December 2026
**Status:** Local verification **PASS** · Production ingestion **BLOCKED** (pending approved DB repair) · Production billing **HELD**

## Configuration Summary

- `CLOUD_MODE=true`
- `WP_MANAGED=false` for isolated local testing (`true` on managed production)
- `BILLING_ENABLED=false`, `BILLING_HOLD=true` in production and held local tests
- Fresh empty database bootstrap: `supabase/development_full_schema.sql`
- Legacy database forward repair (pending, **not applied to production**): `supabase/migrations/20261219101752_reconcile_legacy_accounting.sql`

## Automated & Build Evidence

- The server passed 135 tests with `CLOUD_MODE=true`. The repository lint and typecheck commands passed.
- [Fresh and upgraded Cloud](../local-container-acceptance.md) passed alongside Community in one uninterrupted WSL run with rebuilt images, including restart and persistence. See [provider verification](provider-verification.md) for the separate hosted test results.
- The new password trigger passed local rollback injection on fresh and upgraded databases. Existing installations require a separate migration rehearsal and approval.
- `node --test packages/server/tests/billing-policy.test.js` (after idempotent downgrade fix): **1/1** PASS.
- Sequential frontend builds passed for V1 (11.81s), V2 (12.53s) and marketing (7.88s). Vite warned about chunks over 500 kB.
- Prior 11-container Docker acceptance (`~/wp-local-65-8/accept/flow11.log`): all 8 Cloud application checks + isolated billing/webhook/receipt check PASSED.

## Historical production read-only checks (19 December 2026)

- `https://webpulseanalytics.tech` → `308`
- `https://www.webpulseanalytics.tech` → `200 text/html`
- `https://app.webpulseanalytics.tech` → `200 text/html`
- `https://beta.webpulseanalytics.tech` → `200 text/html`
- `https://cdn.webpulseanalytics.tech/tracker.js` → `200 application/javascript`
- `https://api.webpulseanalytics.tech/api/v1/meta` → `200` (`cloudMode: true`, `billingEnabled: false`, `promotionsEnabled: false`, `subscriptionLimitsEnabled: true`, `projectLimitsEnabled: true`)
- `https://api.webpulseanalytics.tech/api/v1/projects` (anonymous) → `401`
- `Origin: https://app.webpulseanalytics.tech` / `https://beta.webpulseanalytics.tech` → `200` with `Access-Control-Allow-Credentials: true`, `Vary: Origin`
- `Origin: https://evil.example.test` → `403`

## Outstanding Cloud Blockers

1. **Legacy accounting schema mismatch on `brjltpxgthgjiaufycvc`:** missing `usages.user_id`, `usages.count`, `usages.period`, `counters.key`, unique indexes, `plans.allowed_origins_limit`, `projects.is_public_shared`, `alpha_feature_usage`, and duplicate project-month usage buckets.
2. **External provider verification pending:** real Google OAuth user consent (ensure `http://localhost:5175` is added on the default client if used), real personal mailbox delivery, public DNS verification, and external Razorpay test webhooks.
3. **Hosted test checkout passed** all 25 steps on 20 December with the local Cloud backend. External webhook delivery and live settlement remain untested. See [provider evidence](provider-verification.md).

## Reproducible Local Test Command

```powershell
$env:NODE_ENV='test'; $env:CLOUD_MODE='true'; $env:WP_MANAGED='false'
$env:BILLING_ENABLED='false'; $env:BILLING_HOLD='true'
$env:JWT_SECRET='test-jwt-secret-min-32-chars-local-0000'
$env:SUPABASE_URL='http://127.0.0.1:54321'; $env:SUPABASE_SERVICE_KEY='test-service-key-placeholder'
$env:FRONTEND_URL='http://localhost:5173'; $env:V2_FRONTEND_URL='http://localhost:5175'
$env:MARKETING_URL='http://localhost:5174'; $env:BACKEND_URL='http://localhost:3000'
$env:GOOGLE_CLIENT_ID='test-client.apps.googleusercontent.com'
npm --workspace=@webpulse/server test
```
