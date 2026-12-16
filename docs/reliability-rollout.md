# Reliability rollout

## Billing and sessions

Before updating the API, verify that user_sessions is available. The API and sockets require a recorded, active session. A store outage now interrupts authentication. Verification codes issued before this release must be resent. Deploy the auth changes together across instances.

Check for duplicate non-null provider_payment_id values before applying migration 20261215000100. Reconcile conflicting rows with the payment provider. The unique index deliberately fails on existing duplicates. Apply the migration before switching the API. Confirm the service role can execute apply_captured_payment and that customer roles cannot.

Run `node packages/server/scripts/reconcile-payments.mjs` from the repository root with server configuration. It reads the previous day of provider payments by creation time. Supply two Unix timestamps in seconds to audit an older window of at most one day. Use historical windows for later refunds. Exit 0 means no discrepancies, 1 means incomplete and 2 means review required. Results identify payments by the first 16 hexadecimal characters of SHA-256 of the provider payment ID. Review missing, duplicate, mismatched and refunded transactions against provider records. The command never initiates refunds or changes access.

## Shared quotas

Set WP_REDIS_REST_URL and WP_REDIS_REST_TOKEN only on the server. Use the same isolated HTTPS Redis REST service supporting EVAL and TIME for every replica in one environment. The two settings enable distributed API and ingestion quotas. Unconfigured replicas use local counters. Partial configuration or store failure returns 503. Monitor 503 and 429 rates during rollout. Credential limits remain local.

## Tracker

Offline events use only page memory, capped at 20 events and one minute. Leaving the page can discard them. Call `window.tracker('consent', false)` to stop delivery and discard queued events, and pass true to resume. On sites requiring opt-in, load the tracker only after permission. Previously sent requests cannot be recalled.
