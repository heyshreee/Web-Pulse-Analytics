# Phase 4 checkout and promotions

[Phase 4.5](phase-4-5-reconciliation.md) supersedes the reservation and settlement behavior described here.

This phase covers the Cloud API and local PostgreSQL. The dashboard, administrative promotion management and complimentary upgrades remain separate work. Production billing stays disabled. No hosted database or provider is needed to run the tests.

## API contract

- Authenticated `POST /api/v1/payment/promo/validate` accepts a paid `planId` and optionally one of `couponCode` or `offerId`. Codes are trimmed and normalized to uppercase. A targeted offer must belong to the session user and match the requested plan. The response includes `quote` with `planId`, `currency`, `grossAmount`, `discountAmount` and `finalAmount` in INR.
- Authenticated `POST /api/v1/payment/order` accepts the same inputs. It recalculates the quote, stores an intent, requests the order in integer paise and binds the provider ID once. The existing `order` and `keyId` response fields are preserved. The minimum payable amount chosen for this phase is INR 1. Client amounts, multiple discounts and free or custom plans are rejected.
- Authenticated `POST /api/v1/payment/verify` verifies the checkout signature and ownership. The provider-only `POST /api/v1/payment/webhook` verifies the raw JSON bytes with a separate `RAZORPAY_WEBHOOK_SECRET`. An empty secret disables the callback. Only `payment.captured` triggers settlement.
- Both paths fetch the provider order and payment, check the intent and capture evidence, then call `apply_captured_payment_v2`. Duplicate delivery returns success without a second redemption. There is no legacy settlement fallback.

## Verification

Run the server suite with dummy test settings and the PostgreSQL harness described in [Phase 3.5](phase-3-5-verification.md). The HTTP tests use a loopback Express server and simulated provider and database clients. The PostgreSQL harness executes the actual SQL on disposable databases. It exercises a fresh schema and an upgrade from the pre-Phase 3 baseline.

The local run passed 33 PostgreSQL checks on PostgreSQL 17.12. Each Cloud installation handled ten concurrent calls for the same discounted order with one successful settlement. The tests also cover one-time provider binding, half-paise rounding, expired and exhausted coupons, targeted offers, role privileges and replay.

## Before any release

- Preview and order creation do not reserve promotion capacity. Settlement rechecks availability under lock. Expiry, revocation or competing orders can leave a captured payment requiring reconciliation. Define a reservation or reconciliation and refund policy before enabling real charges.
- Failed provider creation can leave a failed intent. A failed database bind can leave an unbound intent and an external order. Such orders cannot settle through this flow.
- When a webhook wins the race, the ledger and plan update but the browser-only activity log and email do not run. Reliable notification delivery would require separate work.
- Hosted PostgREST, live provider delivery and serverless raw-body handling were not tested. No production release is authorized.
