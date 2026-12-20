# Feature Verification Matrix — Cloud vs Self-Host Community

**Date:** 19 December 2026
**Working-tree base:** `b2636a926e6eed88dbdb3496be3ea8c7ba3e673d` (with uncommitted local fixes)

## Current verification

Use the [candidate decision](final-release-readiness.md), [browser results](browser-acceptance.md), [Docker evidence](../local-container-acceptance.md) and [provider verification](provider-verification.md) for the latest results. The matrix below predates the acceptance rerun.

## Historical matrix

| Feature | Community | Nano | Lite | Pro | Max | Enterprise | UI | Backend | DB / Migration | Integration Tests | Browser Tests | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Marketing website & docs | Yes | Yes | Yes | Yes | Yes | Yes | PASS (build) | N/A | N/A | PASS (12/12) | PARTIALLY VERIFIED | Build 4.34s |
| Registration & email verification | Yes | Yes | Yes | Yes | Yes | Yes | PASS (build) | PASS | PASS (prior) | PASS | PARTIALLY VERIFIED | Email PII logs scrubbed |
| Password reset & revocation | Yes | Yes | Yes | Yes | Yes | Yes | PASS (build) | PASS | PASS (prior) | PASS | PARTIALLY VERIFIED | Replay rejected |
| Google OAuth login & linking | Yes | Yes | Yes | Yes | Yes | Yes | PASS (build) | PASS | PASS (prior) | PASS (mock/synthetic) | PARTIALLY VERIFIED | Default client lacks `:5175` |
| V1 Dashboard | Yes | Yes | Yes | Yes | Yes | Yes | PASS (build) | PASS | PASS | PASS (26/26) | PARTIALLY VERIFIED | Build 12.29s |
| V2 Beta Observatory | Yes | No | No | Yes | Yes | Yes | PASS (build) | PASS | PASS | PASS (16/16) | PARTIALLY VERIFIED | Build 12.04s |
| Project creation & quotas | Unlimited | 1 | 3 | Plan cap | Plan cap | Custom | PASS | PASS | PASS (local) | PASS | PARTIALLY VERIFIED | Atomic quota RPC |
| Pageviews & custom events | Yes | 10K/mo | Plan cap | Plan cap | Plan cap | Custom | PASS | PASS | BLOCKED (prod) | PASS (local) | PARTIALLY VERIFIED | Prod needs accounting repair |
| Live visitors / Socket.IO | Yes | Yes | Yes | Yes | Yes | Yes | PASS | PASS | PASS | PASS (unit + prior Docker) | PARTIALLY VERIFIED | Per-membership room isolation |
| Team invitations & roles | Yes | Plan cap | Plan cap | Plan cap | Plan cap | Custom | PASS | PASS | PASS (local) | PASS | PARTIALLY VERIFIED | Transactional invitation RPC |
| API keys & atomic rotation | Yes | Yes | Yes | Yes | Yes | Yes | PASS | PASS | PASS (local) | PASS | PARTIALLY VERIFIED | Conditional rotation RPC |
| Domain verification (TXT/file) | Yes | Origin cap | Origin cap | Origin cap | Origin cap | Custom | PASS | PASS | PASS (local) | PASS | PARTIALLY VERIFIED | Exact proof match enforced |
| CSV exports & reports | Yes | Yes | Yes | Yes | Yes | Yes | PASS | PASS | PASS | PASS | NOT TESTED (session) | Prior Docker run passed |
| Notifications & activity logs | Yes | Yes | Yes | Yes | Yes | Yes | PASS | PASS | PASS | PASS | PARTIALLY VERIFIED | Email logging privacy fixed |
| Public sharing | Yes | Yes | Yes | Yes | Yes | Yes | PASS | PASS | BLOCKED (prod) | PASS (local) | NOT TESTED (session) | `is_public_shared` in repair SQL |
| Razorpay billing & receipts | Disabled (`503`) | Held | Held | Held | Held | Held | PASS | PASS (test) | PASS (local) | PASS (test) | PARTIALLY VERIFIED | Atomic downgrade added |
| Telegram integration | Optional | No | No | Yes | Yes | Yes | PASS | PASS | PASS | PASS (unit) | NOT TESTED | Requires bot token |
