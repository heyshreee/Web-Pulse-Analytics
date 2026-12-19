# Phase 4.5 checkout recovery

This changes the Cloud backend only. The production billing hold remains in force. No scheduler, dashboard changes, public recovery endpoint or automated refunds were added.

## When a discount is reserved

Preview only checks availability. Order creation locks the promotion row, checks both redeemed and held capacity and saves the order with an immutable deadline. The response includes `quote.reservedUntil` for a discounted order. The default hold lasts 15 minutes or until the promotion expires, whichever comes first. The database clock controls expiry.

Only unexpired orders in the created state count toward global coupon limits, per-user limits or a single targeted offer. Failed creation and failed binding conditionally close only the matching unbound order. If cleanup is unavailable, the deadline still releases capacity without a timer. Paid, cancelled and failed orders do not hold capacity.

Settlement excludes its own reservation and checks current eligibility under the same promotion lock. An expired or pre-migration order can reacquire available capacity. It cannot take another order's hold. A revoked or exhausted promotion requires review. A hold does not override revocation.

## When a payment is captured

Both the browser callback and signed webhook refetch the provider order and payment. PostgreSQL matches the receipt UUID, owner, plan, currency, order and paid amount against the locked intent. An unbound, open intent can recover its provider ID from verified receipt evidence. A closed intent cannot be reopened by a callback.

The service-only `capture_reconciliation` table records the provider IDs, amount in paise, currency, outcome, reason, attempts and timestamps. No raw event, signature or customer profile is stored. The settlement runs inside a subtransaction so a failed write rolls back the ledger, entitlement and redemption together. Redelivery of a settled payment does not repeat them.

| State | Handling |
| --- | --- |
| `settled` | Return success. Duplicate deliveries report no new application. |
| `retry` | Return HTTP 503. Redeliver or retry after the dependency recovers. |
| `review` | Webhook returns HTTP 202 after persistence. Browser verification returns HTTP 409 with `PAYMENT_REVIEW`. Tell the buyer to avoid paying again. |
| `refunded` | Terminal. Browser verification returns `PAYMENT_REFUNDED`. Replay cannot upgrade the plan. |

## Operator procedure

1. Inspect open cases oldest first using the service role. Match the payment and order IDs to the provider record. Keep identifiers out of logs and reports.
2. For a transient failure, use the server-side `retryCapture(gateway, db, paymentId)` helper with the configured test gateway and service client. It fetches fresh evidence. A signed redelivery uses the same settlement path. Review cases are rechecked on redelivery and can settle if the conflict clears.
3. For a missing intent, conflicting evidence or unavailable discount, investigate the cause before replay. Never modify the immutable quote or manually grant a plan to bypass settlement.
4. If a full refund has already been independently confirmed, record the exact payment ID, order ID, full amount in paise and unique provider refund reference through `confirm_capture_refund`. This service-only operation trusts the operator's evidence. It does not call a refund API. It rejects settled cases and mismatched amounts and closes the associated open order. Partial refunds require separate review.

If the database cannot record the capture at all, the service returns a failure and depends on redelivery. A provider capture that never reaches either callback cannot be discovered through the local queue. Provider-wide polling and reliable notification delivery remain outside this change.

## Local verification

The PostgreSQL harness uses a disposable loopback cluster and exercises fresh Cloud installation, upgrade and Community isolation. It races ten checkouts against global, per-user and offer capacity, tests expiry and cancellation, forces a late settlement failure and races ten retries. HTTP tests use dummy credentials and simulated gateway responses. Hosted databases, actual payment delivery and actual refunds were not used.
