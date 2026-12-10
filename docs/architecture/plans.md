# WebPulse Analytics — Subscription Plans, Quotas & Entitlements

This document is the canonical reference for WebPulse Analytics' 5-tier commercial and entitlement model (`nano`, `lite`, `pro`, `max`, `enterprise`), matching [`shared/constants/src/plans.js`](../../shared/constants/src/plans.js), [`packages/server/src/config/plans.js`](../../packages/server/src/config/plans.js), and [`supabase/seed.sql`](../../supabase/seed.sql).

---

## 1. Canonical 5-Tier Resource Limits & Pricing

| Resource / Limit | Nano (Free) | Lite | Pro | Max | Enterprise |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Plan ID** | `nano` | `lite` | `pro` | `max` | `enterprise` |
| **Pricing (INR / USD)** | `₹0` / `$0` | `₹199` / `$2.49` | `₹699` / `$8.99` | `₹1,999` / `$24.99` | `Custom` |
| **Monthly Events (account-wide)** | `10,000` | `100,000` | `1,000,000` | `2,000,000` | `50,000,000` *(negotiated)* |
| **Active Projects** | `1` | `3` | `10` | `25` | `500` *(negotiated)* |
| **Verified Origins / Project** | `3` | `10` | `10` | `50` | `100` *(negotiated)* |
| **Team Members / Project** | `1` (owner) | `3` | `3` | `25` | `100` *(negotiated)* |
| **Raw Event Retention (UTC)** | `7 days` | `30 days` | `90 days` | `365 days` | `730 days` *(negotiated)* |
| **Dashboard Auto-Refresh** | `60s` | `30s` | `5s` | `5s` | `1s` |
| **API Rate Limit** | `30/min` | `60/min` | `600/min` | `300/min` | `6,000/min` |
| **Ingestion Rate / Burst** | `10/s` (burst `20`) | `30/s` (burst `60`) | `100/s` (burst `200`) | `250/s` (burst `500`) | `1,000/s` (burst `2,000`) |
| **Shared Reports / UTC Month** | `1` | `10` | `25` | `500` | `500` |
| **Shared Report Link Expiry** | `7 days` | `30 days` | `90 days` | `365 days` | `730 days` |
| **Storage Limit** | `1 GB` | `5 GB` | `20 GB` | `100 GB` | `500 GB` |

### Legacy Plan Alias Normalization

`normalizePlanId()` maps historical database or payload aliases seamlessly:
- `free` → `nano`
- `basic` → `lite`
- `business` → `max`

---

## 2. Feature Entitlements & Surface Access Matrix

Enforced server-side via `requireFeature(featureKey)` and `requireSurfaceAccess()` in [`packages/server/src/middlewares/entitlements.js`](../../packages/server/src/middlewares/entitlements.js):

| Feature / Surface Flag | Nano | Lite | Pro | Max | Enterprise |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Core Visitor, Page, Source, Country & Device Analytics** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Custom Events & Basic REST API** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Verified Origin Protection & Security Alerts** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Limited Snapshot Report Sharing** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Globe Analyze & Advanced Geo (`globe_analyze`)** | ❌ | ✅ | ✅ | ✅ | ✅ |
| **Advanced Filters (`advanced_filters`)** | ❌ | ✅ | ✅ | ✅ | ✅ |
| **CSV & PDF Exports (`csv_export`, `pdf_export`)** | ❌ | ✅ | ✅ | ✅ | ✅ |
| **Team Collaboration (`team_collaboration`)** | ❌ | ✅ | ✅ | ✅ | ✅ |
| **Real-Time Analytics & Live Logs (`real_time_analytics`, `live_visitor_logs`)** | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Heatmaps, Scheduled Reports & Webhooks** | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Email Integrity (`email_integrity`)** | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Custom Dashboards (`custom_dashboards`)** | ❌ | ❌ | ❌ | ✅ | ✅ |
| **Organization Analytics & Immutable Audit Logs** | ❌ | ❌ | ❌ | ✅ | ✅ |
| **Stable V1 Console (`access.v1`)** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **V2 Beta Observatory (`access.v2_beta`)** | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Alpha Experimental Flags (`access.alpha`)** | ❌ | ❌ | ❌ | ✅ | ✅ |

---

## 3. Quota, Billing & Operational Guarantees

1. **Atomic Event Quotas (`usage.service.js` + `consume_monthly_event_quota`):** Monthly event consumption is shared across an account's projects in UTC (`YYYY-MM`) with `public.ingested_events` deduplicating retries carrying the same `event_id`.
2. **Quota Alerts:** Emits deduplicated notifications at **80%**, **90%**, and **100%** usage per UTC month. At 100%, billable ingestion stops while authenticated dashboard reads remain accessible.
3. **Razorpay Checkout (`payment.controller.js`):** Orders and verifications derive plan prices server-side via `getPlanLimits(planId)`, verify HMAC signatures using `crypto.timingSafeEqual`, and check `order.notes.userId === req.user.id`.
4. **Role-Based Project Access (`projectAuth.js`):** `viewer` (1) < `analyst` (2) < `editor`/`admin` (3) < `owner` (4). Privilege escalation to `owner` via role updates is rejected.
5. **Immutable Audit Logs & Webhooks (`Max` / `Enterprise`):** `PUT`/`PATCH`/`DELETE /api/v1/audit-logs/:id` always return `403 AUDIT_IMMUTABLE`; outbound webhooks require HTTPS, pass delivery-time DNS SSRF validation (`assertSafeWebhookTarget`), and include HMAC-SHA256 `X-WebPulse-Signature` headers.

See [Database Schema](../database/schema.md) and migrations `20261128000001` through `20261210000001` in [`supabase/migrations/`](../../supabase/migrations/).
