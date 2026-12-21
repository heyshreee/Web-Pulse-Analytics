# Manually verify Cloud and Community

The API determines the edition. Open its `/api/v1/meta` before signing in. Use a separate browser profile per installation because cookies can cross ports on the same hostname. Keep accounts, databases, secrets and tracking IDs separate. Never point a local checkout at production storage.

## Cloud on localhost

1. Install the [disposable API prerequisites](troubleshooting.md#disposable-development-api) and workspace dependencies. Build the tracker with `npm --workspace=@webpulse/tracker run build`.
2. Run `EDITION=cloud npm run dev:isolated` in a POSIX shell. In PowerShell set `$env:EDITION='cloud'` and then run `npm run dev:isolated`. Leave the terminal open. [Local metadata](http://localhost:3000/api/v1/meta) should show `cloudMode=true` and `billingEnabled=false` for this launcher.
3. In separate terminals run `npm run dev:v1`, `npm run dev:v2` and `npm run dev:marketing`. Set `VITE_API_URL=http://localhost:3000/api` before startup. Check the browser Network panel for the actual API host.
4. Use [V1](http://localhost:5173/login) with a local test account or [configured Google login](troubleshooting.md). Check the plan, usage and project list. Open [Beta](http://localhost:5175/dashboard) with the same account. Nano should see a plan gate. An eligible Max account should reach the dashboard. Review [the setup page](http://localhost:5174/docs/deployment#manual-testing).
5. Stop the disposable processes with Ctrl+C before reusing their ports. The local API discards its data at shutdown. Close that browser profile.

## Community on localhost

Follow [first start](self-host-mode.md#first-start) on a separate machine or after freeing the ports. The Compose override provisions a private database. Verify both mode and billing flags are false. Use the bootstrap login in V1. Open Settings → Instance, verify database connectivity and confirm that no upgrade is required to use Beta.

Create a project, allow your local test origin and install the [local snippet](self-host-mode.md) there. Open a unique test path once. In Network, verify the collector host and successful response. Find the path in analytics, then select the same project in V2. Remove bootstrap credentials as instructed. Restart with the same Compose project and volume. Sign in again and confirm the project persists. Never use `down -v` to test persistence.

## Deployed environments

- **Hosted Cloud** — Check [production metadata](https://api.webpulseanalytics.tech/api/v1/meta) for Cloud enabled and billing held during this rollout. Use an existing [V1](https://app.webpulseanalytics.tech) session to compare project, usage and [Beta](https://beta.webpulseanalytics.tech) access. Keep these checks read-only. Skip checkout, new tracking events and changes to account settings.
- **Community on your own domain** — Provision private storage on a separate host using the [self-host guide](self-host-mode.md). Configure your own API, dashboard, site and tracker URLs before building static assets. Follow [proxy and TLS instructions](deployment/community.md). Publish only HTTPS frontends and the proxied API. Keep Vite, PostgreSQL, PostgREST and the gateway private. Verify the API flags, sign-in and project access again. Inspect tracker and socket destinations for unexpected Cloud traffic. Rehearse [recovery](backup-restore.md) in isolation before accepting traffic. Use a staging origin for write tests.

## Payment checks in an isolated Cloud sandbox

The disposable launcher above holds checkout. For a separate [Cloud test setup](cloud-mode.md), use server-side Test Mode credentials and a dedicated test webhook secret. On that isolated server only, set `NODE_ENV=development`, `WP_ENVIRONMENT=development`, `WP_MANAGED=false`, `CLOUD_MODE=true`, `BILLING_ENABLED=true` and `BILLING_HOLD=false`. Set `RAZORPAY_KEY_ID` to a key beginning with `rzp_test_` and supply the corresponding `RAZORPAY_KEY_SECRET` and separate `RAZORPAY_WEBHOOK_SECRET` privately. Restart the isolated API and verify both Cloud and billing are enabled. Stop if the checkout lacks the Test Mode indicator. Never copy production keys or reuse a historical payment for refund testing.

1. Check cancellation and failure leave the plan and receipts unchanged. On success match the owner, order, payment, currency and amount in paise to exactly one receipt and the intended plan.
2. With the local database prerequisites installed, run `node scripts/test-razorpay-flows.mjs` for signed local fixtures. Check that an invalid signature fails and a replay cannot grant a second upgrade.
3. Provider delivery requires a separately authorized, reachable HTTPS test endpoint at `/api/v1/payment/webhook`. Check the provider delivery log and a single settlement after replay. Local fixtures alone cannot verify delivery.
4. Refund a separate synthetic capture in Test Mode. Verify the refund is processed and the payment shows the full amount refunded. Record refund and entitlement decisions separately. The capture handler does not automatically reverse a plan on a refund event.
