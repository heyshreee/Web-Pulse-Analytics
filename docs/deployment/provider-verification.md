# Provider Integration Verification

## 20 December 2026 investigation

**Hosted test checkout — PASS.** The paced run lasted from 07:46:18 to 07:52:18 UTC. `wp-rc20/hosted-paced/results.json` records 25 passing steps, 238 layout samples, 71 screenshots and no missing phases, unexpected network failures, console errors, uncaught page errors, overflow or blocked production attempts. Chrome received HTTP 200 on the consent POST. The checkout observations include six intentional script blocks with corresponding network and console notices, eight SDK header warnings, three cancelled chunks, two cancelled images and one cancelled order deletion on dismissal. These counts overlap. The three flows used the hosted bank simulator. A separate local suite with a simulated provider passed independently. External email delivery, real webhooks and live settlement were not tested.

Three distinct test orders ran against Razorpay's hosted checkout in Chrome using a loopback Cloud backend. The launcher reads only the two payment variables from the designated file and requires the test prefix. Cancellation and the bank simulator's Failure action each left the order created, the account on Nano, the paid ledger empty and V2 access denied. The Success action passed server signature verification and produced one paid row and a payment history entry. Pro gained V2 API access to the original project. Download returned a PDF and the in-memory mailbox received a receipt attachment for the synthetic account. Downgrade restored Nano and V2 returned 403 again. Rendered Pro dashboard checks used a separate local entitlement fixture.

An earlier combined run completed those checks but failed on HTTP 429 from the local projects endpoint. The test now waits 61 seconds after the Nano checks for the account's rolling budget to clear and reuses the billing page after dismissal. Neither the application limit nor the failure criteria changed.

Chrome traced the HTTP 400 to a POST to Razorpay's standard checkout consent endpoint. The provider reported an invalid email. The first attempt to edit the optional field used a selector that could miss it. The hosted fixture now uses the reserved example.com domain for both the synthetic WebPulse account and the checkout form. The test checks the field value after blur. The isolated bank failure rerun received HTTP 200 for consent, displayed the error message and preserved Nano with no paid history. Diagnostic runs omit required phases and remain failed by design.

During diagnosis one test order returned a local 502 PAYMENT_GATEWAY_ERROR. Later orders completed. Loading the optional Sentry and Stripe scripts induced requests to send telemetry and open an unrelated payment frame. The runner now deliberately blocks those two precise script URLs in the provider frame. It records the corresponding blocked loads, the SDK's two known unreadable-header messages and specific cancelled logo, script and dismissal requests. Static logo and flag reads are limited to the observed GET paths in the Razorpay frame. Payment, order, bank, consent and verification responses are never synthesized. A real HTTP 400 still fails even after all functional checks succeed. The network policy has separate regression tests.

## Historical run, 19 December 2026

**Razorpay hosted test checkout — PARTIALLY VERIFIED.** Chrome used the local Cloud billing UI with a verified test key prefix. A simulated bank failure displayed the application's failure message and left the synthetic account on Nano with no paid row. A subsequent simulated success completed server verification, created one paid row, unlocked Pro and appeared in payment history. The settings UI downloaded a PDF and dispatched a receipt attachment to the in-memory Resend collector. Downgrade restored Nano. No live billing, webhook configuration or external email delivery was exercised.

The first two cancellation attempts timed out. The targeted Chrome retry used the provider close control, confirmed the cancellation message, checked the Nano account and verified an empty paid ledger and a created order.

**Combined run — FAIL.** On 19 December from 17:37:49 to 17:41:11 UTC, Chrome completed all three distinct test orders in sequence. All 25 recorded steps succeeded in `rc-hosted/results.json`, including the receipt and downgrade. The report still failed and the browser process returned 1. It recorded an external HTTP 400, 15 aborted requests, 11 failed requests and 28 console errors. The guard blocked 11 third-party requests for Sentry, Stripe, unpkg and an Amazon S3 resource. These are overlapping observations. No WebPulse production host appeared in the block list. The later consent investigation is documented above.

The receipt test verifies the PDF header and receipt attachment dispatched to the local collector. Real email delivery, provider webhooks and live settlement were not exercised. The independent `test-razorpay-flows.mjs` suite uses a mock gateway with real PostgreSQL and PostgREST.

## Earlier verification

| Provider | Area | Historical status | Evidence / Notes |
|---|---|---|---|
| **Resend** | Email logging privacy (all 11 methods) | **PASS** | All `console.log(email)` and raw `error` logs removed in `packages/server/src/services/email.service.js`; verified by new `packages/server/tests/email-privacy.test.js`. |
| **Resend** | Test-inbox delivery & OTP/reset flows | **PASS (historical)** | Documented in `mode-verification.md`; not re-sent in this session. |
| **Resend** | Personal mailbox deliverability / spam check | **BLOCKED** | Requires owner permission & personal mailbox. |
| **Google OAuth** | Token/subject/email_verified validation | **PASS** | Covered by `packages/server/tests/security.test.js` (132/132 server suite pass). |
| **Google OAuth** | Localhost `:5173` & `:5175` prompt | **PASS (historical)** | Documented in `mode-verification.md` using local client override; default client still returns `origin_mismatch` on `:5175`. |
| **Google OAuth** | Real user consent & Google-issued token | **BLOCKED** | Requires interactive personal Google account consent. |
| **Razorpay** | Atomic/idempotent downgrade & concurrent race | **PASS** | Conditional `.neq('plan', 'nano')` update in `payment.controller.js`; concurrent + DB-error + repeat assertions in `billing-policy.test.js`. |
| **Razorpay** | Community billing disabled (`503`) | **PASS** | Verified in Community mode server tests. |
| **Razorpay** | Test-mode checkout & Resend receipt | **PASS (historical)** | Documented in `mode-verification.md` and `flow11.log`. |
| **Razorpay** | External test webhook, failed/cancelled/expired/refund | **BLOCKED** | Requires external webhook endpoint & owner approval. |
| **Domain Verification** | Exact file proof & redirect refusal | **PASS** | Covered by `packages/server/tests/security.test.js`. |
| **Domain Verification** | Public DNS propagation & external HTTPS | **BLOCKED** | Requires authorized publicly controlled domain. |
