# WebPulse Analytics — Tracker SDK Integration Guide (`@webpulse/tracker`)

This guide covers browser and server integration of `@webpulse/tracker` (`v1.0.0`), the standalone zero-dependency tracking SDK for WebPulse Analytics.

- [1. Overview & Compatibility](#1-overview--compatibility)
- [2. Installation Methods](#2-installation-methods)
- [3. Script Attributes & Command Queue (`window.tracker.q`)](#3-script-attributes--command-queue-windowtrackerq)
- [4. Custom Events & SPA Navigation](#4-custom-events--spa-navigation)
- [5. Transport, Unload Safety & Deduplication](#5-transport-unload-safety--deduplication)
- [6. Origin Verification & Automatic Mode (`data-site="auto"`)](#6-origin-verification--automatic-mode-data-siteauto)
- [7. Privacy, Bot Filtering & IP Anonymization](#7-privacy-bot-filtering--ip-anonymization)
- [8. Server-Side Rendering (`@webpulse/server`)](#8-server-side-rendering-webpulseserver)
- [9. Troubleshooting](#9-troubleshooting)

---

## 1. Overview & Compatibility

- **Package:** `packages/tracker` (`@webpulse/tracker` `v1.0.0`)
- **Zero Runtime Dependencies:** Built from `packages/tracker/src/browser/` into `dist/tracker.js` and minified `dist/tracker.min.js` with zero React, Supabase, Socket.IO, or Node built-ins.
- **Zero Browser Storage:** Sets **no cookies** and writes **no keys** to `localStorage` or `sessionStorage` on tracked visitor sites.
- **Preserved Contracts:** Supports both `v1` endpoints (`/api/v1/track/*`) and legacy endpoints (`/api/track/*`), `data-site="auto"`, `trk_...`, UUID, and `wpk_...` identifiers, and `window.tracker` / `window.tracker.q` command queueing.

---

## 2. Installation Methods

### Option A: Production CDN (`data-site="auto"` or Explicit Tracking ID)

Recommended when serving the minified SDK from the edge CDN (`https://cdn.webpulseanalytics.tech/tracker.js`):

```html
<!-- Automatic verified-origin mode (requires a verified origin in project_origins) -->
<script
  defer
  src="https://cdn.webpulseanalytics.tech/tracker.js"
  data-site="auto"
></script>
```

Or bind an explicit public tracking ID (`trk_...` or project UUID):

```html
<script
  defer
  src="https://cdn.webpulseanalytics.tech/tracker.js"
  data-site="trk_719084467c49"
></script>
```

### Option B: API-Hosted Site-Scoped Script (Auto-Init)

Served directly by `@webpulse/server` via `renderTrackerScript()`:

```html
<script src="https://api.webpulseanalytics.tech/api/v1/track/YOUR_TRACKING_ID/script.js" defer></script>
```

For local development (`@webpulse/server` on port `3000`):

```html
<script src="http://localhost:3000/api/v1/track/YOUR_TRACKING_ID/script.js" defer></script>
```

Legacy `/api/track/YOUR_TRACKING_ID/script.js` remains 100% supported for existing embeds.

### Option C: Command Queue (`window.tracker.q`)

```html
<script src="https://api.webpulseanalytics.tech/api/v1/track/script.js" defer></script>
<script>
  window.tracker = window.tracker || function () {
    (window.tracker.q = window.tracker.q || []).push(arguments);
  };
  window.tracker('init', 'YOUR_TRACKING_ID');
  window.tracker('track', 'page_view');
</script>
```

---

## 3. Script Attributes & Command Queue (`window.tracker.q`)

| Attribute | Accepted Values | Behavior |
| :--- | :--- | :--- |
| `data-site` | `trk_...`, UUID, `"auto"`, `wpk_...` | Sets active site/tracking ID and sends an initial `page_view` on load. Invalid values are ignored with a console warning. |
| `data-api` | `http://...` or `https://...` | Overrides the collector base URL or explicit endpoint (must contain no credentials, query string, hash, or whitespace). |

When `<script src="https://api.webpulseanalytics.tech/api/v1/track/script.js">` or `/api/track/:trackingId/script.js` loads from `@webpulse/server`, `apiBaseUrl` is derived strictly from the allowlisted request host (`resolveTrackerApiBaseUrl`) and embedded via XSS-safe `safeJsonLiteral` inside an IIFE.

---

## 4. Custom Events & SPA Navigation

- **Automatic SPA Tracking:** `@webpulse/tracker` hooks `history.pushState`, `history.replaceState` (when the URL actually changes), and `window` `popstate` events once per page (guarded against double initialization if the tag loads twice).
- **Custom Events:**
  ```javascript
  if (typeof window.tracker === 'function') {
    window.tracker('track', 'checkout_completed', {
      plan: 'pro',
      value: 699,
      event_id: 'optional-idempotency-key'
    });
  }
  ```

---

## 5. Transport, Unload Safety & Deduplication

- **Primary Transport:** Sends JSON via `fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': siteId }, body, keepalive: true })`.
- **Unload & Fallback Transport:** On `pagehide` / `beforeunload` (or if `fetch` throws/rejects), falls back to `navigator.sendBeacon(endpoint, new Blob([body], { type: 'application/json' }))` and plain `text/plain` string fallback. `@webpulse/server` parses `text/plain` JSON safely (`100kb` limit) on `/api/track` and `/api/v1/track`.
- **Deduplication:**
  - Rapid identical `page_view` calls for the same `(siteId, url)` within `1000ms` are suppressed client-side (`DEDUPE_WINDOW_MS`).
  - Repeated `event_id` values are dropped client-side (`MAX_SEEN_EVENT_IDS = 200`) and deduplicated server-side in `public.ingested_events` so retries never double-count monthly quota.
  - Server-side `requestCache` also drops rapid duplicate `(ip, userAgent, projectId)` hits (`1000ms` on `/events`, `5000ms` on `/:trackingId`).

---

## 6. Origin Verification & Automatic Mode (`data-site="auto"`)

Project origins are managed per project in `public.project_origins` (`/api/v1/projects/:id/origins`):

- **Verification Methods:**
  - **DNS TXT:** `_webpulse-verify.<hostname>` containing `webpulse-verification=<token>`
  - **Verification File:** `<origin>/.well-known/webpulse-verify-<token>.txt` containing `webpulse-verification=<token>`
- **Exact Origin Matching:** Origins normalize to `<scheme>://<hostname>[:non-default-port]`. Wildcards and automatic subdomains are rejected.
- **`data-site="auto"`:** Requires a valid `Origin` (or `Referer`) header matching a `status = 'verified'` row in `project_origins`; pending, blocked, or unregistered origins receive `403 ORIGIN_NOT_VERIFIED`.
- **Legacy 0-Origin Grace Mode:** When a project has `0` rows in `project_origins`, `trk_*` ingestion is permitted with `X-WebPulse-Origin-Warning: unverified-fallback` unless `STRICT_ORIGIN_VERIFICATION=true` is set on the server (which rejects unverified projects with `403 ORIGIN_VERIFICATION_REQUIRED`).

---

## 7. Privacy, Bot Filtering & IP Anonymization

- **Bot Filtering:** `isBot` filters crawlers, headless UAs, and requests missing `Accept-Language` before analytics writes (skipped for authenticated server-side `wpk_*` API calls).
- **IP Anonymization:** Controlled by `project_settings.anonymize_ip` (defaults to `true` when missing). `anonymizeIp()` masks IPv4 to `/24` (`x.x.x.0`) and IPv6 to `/48` before storing `visitors.ip_address` and `activity_logs.ip_address`.
- **Geo Enrichment:** `getHighAccuracyGeo()` resolves approximate country/region/city/coordinates via HTTPS `https://ipwho.is` (cached 24h) with offline `geoip-lite` fallback.
- **No Raw PII in Events:** Do not pass emails, names, tokens, or sensitive query parameters in event names or custom metadata.

---

## 8. Server-Side Rendering (`@webpulse/server`)

`@webpulse/server` consumes `@webpulse/tracker`'s `renderTrackerScript` and `isValidTrackingId` (`packages/server/src/controllers/visitor.controller.js`):

- Rejects malformed or XSS-laden `:trackingId` values with `400 INVALID_TRACKING_ID`.
- Validates `Host` / `x-forwarded-host` against `CANONICAL_DOMAINS`, `BACKEND_URL`, `FRONTEND_URL`, `FRONTEND_URLS` (plus `localhost`/`127.0.0.1` in non-production) and returns `400 INVALID_HOST` for untrusted hosts.

See [`packages/tracker/README.md`](../../packages/tracker/README.md) for SDK build and release procedures.

---

## 9. Troubleshooting

| Issue | Likely Cause | Fix |
| :--- | :--- | :--- |
| `400 INVALID_TRACKING_ID` | Malformed tracking ID or script parameter | Use valid `trk_...`, UUID, `"auto"`, or `wpk_...` |
| `400 INVALID_HOST` | Requesting `/script.js` with unallowlisted `Host` | Use canonical API domain or configured `BACKEND_URL` |
| `403 ORIGIN_NOT_ALLOWED` / `ORIGIN_NOT_VERIFIED` | Site origin missing or unverified in `project_origins` | Register and verify exact origin via DNS TXT or `.well-known` file |
| `429 INGESTION_RATE_LIMITED` | Plan EPS/burst limit exceeded | Check plan ingestion limits in [Plans](../architecture/plans.md) |
