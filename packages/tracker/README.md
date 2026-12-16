# `@webpulse/tracker`

Standalone browser tracking SDK and XSS-safe server script renderer for WebPulse Analytics.

- **Current SDK Version:** `1.0.0`
- **Supported API Version:** `v1` (with full legacy `/api/track/*` compatibility)
- **CDN Distribution:** `https://cdn.webpulseanalytics.tech/tracker.js`
- **Runtime Dependencies:** Zero external browser or Node runtime dependencies (zero React, zero dashboard, zero Supabase client)

---

## 1. Browser & CDN Integration

### Production CDN (Recommended for Automatic Origin Mode or `data-site`)

```html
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

### API-Hosted Script & Command Queue (`window.tracker.q`)

```html
<script src="https://api.webpulseanalytics.tech/api/v1/track/script.js"></script>
<script>
  window.tracker = window.tracker || function () {
    (window.tracker.q = window.tracker.q || []).push(arguments);
  };
  window.tracker('init', 'trk_719084467c49');
  window.tracker('track', 'page_view');
</script>
```

### Site-Scoped Script URL (Auto-Init)

```html
<script src="https://api.webpulseanalytics.tech/api/v1/track/trk_719084467c49/script.js"></script>
```

### Supported `<script>` Attributes

| Attribute | Values | Description |
| --- | --- | --- |
| `data-site` | `trk_...`, UUID, `"auto"`, `wpk_...` | Sets the active site/tracking ID and sends an initial `page_view` on load. Invalid values are rejected without throwing. |
| `data-api` | `https://...` or `http://...` | Overrides the collector base URL or explicit endpoint (must use `http://` or `https://` with no credentials, query, or hash). |

### Custom Events & SPA Navigation

- **Initial & SPA Page Views:** Automatically emitted on initial load (when configured via `data-site` or `/:siteId/script.js`) and on SPA `history.pushState`, `history.replaceState` (when the URL changes), and `popstate` events.
- **Custom Events:**
  ```js
  window.tracker('track', 'cta_clicked', { plan: 'pro', section: 'pricing' });
  ```
- **Duplicate Prevention:** Rapid identical `page_view` calls for the same `(siteId, url)` within `1000ms` are deduplicated, repeated `event_id` values are dropped, and double-loading the script will not double-patch `history.pushState` / `replaceState`.
- **Transport & Unload Safety:** Sends JSON via `fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': siteId }, body, keepalive: true })`, falling back to `navigator.sendBeacon(endpoint, new Blob([body], { type: 'application/json' }))` (and plain-text JSON string `text/plain` compatibility if `Blob` is unsupported or rejected). During `pagehide` / `beforeunload`, `navigator.sendBeacon` is prioritized first. Network or origin errors (`403`, `429`, `5xx`, offline) never throw or trigger retry loops.

---

## 2. Backwards Compatibility & Endpoints

| Surface | Status | Behavior |
| --- | --- | --- |
| `GET /api/v1/track/script.js` & `GET /api/v1/track/tracker.js` | Supported (`v1`) | Generic SDK bundle (uses `data-site` or `window.tracker('init', ...)`). |
| `GET /api/v1/track/:trackingId/script.js` | Supported (`v1`) | Pre-configured SDK bundle with strict `trackingId` validation. |
| `POST /api/v1/track/events` | Supported (`v1`) | Primary ingestion endpoint (`application/json` & `text/plain`). |
| `POST /api/v1/track/:siteId` | Supported (`v1`) | Site-scoped ingestion endpoint (payload includes `pageUrl`). |
| `/api/track/*` (`script.js`, `tracker.js`, `events`, `:siteId`) | Legacy compatible | Preserved verbatim for existing embeds; `data-api` and script-URL inference support `/api/track/*`. |
| `https://cdn.webpulseanalytics.tech/tracker.js` | Production CDN | Serves minified `dist/tracker.min.js` targeting `https://api.webpulseanalytics.tech/api/v1`. |

---

## 3. Server Integration (`@webpulse/server`)

`@webpulse/tracker` exports safe server-side rendering and validation helpers so `@webpulse/server` never interpolates raw request parameters into JavaScript templates:

```js
import {
  renderTrackerScript,
  buildTrackerBundle,
  validateTrackingId,
  validateApiBaseUrl,
} from '@webpulse/tracker';

const script = renderTrackerScript({
  trackingId: req.params.trackingId, // optional for generic /script.js
  apiBaseUrl: 'https://api.webpulseanalytics.tech/api/v1',
  allowedOrigins: ['https://api.webpulseanalytics.tech'],
});
```

Security guarantees in `renderTrackerScript`:
- Strictly validates `trackingId` (`"auto"`, UUID, `trk_...`, `wpk_...`) and throws `TrackerValidationError` (`INVALID_TRACKING_ID`) on XSS/injection payloads.
- Strictly validates `apiBaseUrl` (`http://` or `https://`, no credentials/query/fragment, optional `allowedOrigins` allowlist) and throws `TrackerValidationError` (`INVALID_API_BASE_URL`) on unsafe origins.
- Serializes embedded config via `JSON.stringify` with `<`, `>`, `&`, `\u2028`, and `\u2029` escaping inside a lexically scoped IIFE wrapper.

---

## 4. Build, Test, Lint & Typecheck

From repository root:

```bash
npm --workspace=@webpulse/tracker run build
npm --workspace=@webpulse/tracker test
npm --workspace=@webpulse/tracker run lint
npm --workspace=@webpulse/tracker run typecheck
```

Or from inside `packages/tracker/`:

```bash
npm run build
npm test
npm run lint
npm run typecheck
```

### Build Artifacts (`dist/`)

- `dist/tracker.js` — unminified browser IIFE bundle (for debugging / inspection)
- `dist/tracker.min.js` — minified browser IIFE bundle (deployed to `https://cdn.webpulseanalytics.tech/tracker.js`)
- `dist/index.mjs` — bundled ESM server helper with embedded prebuilt tracker strings (for `@webpulse/server`)
- `dist/index.d.ts` — TypeScript declarations

---

## 5. Release Process & Breaking-Change Policy

### Release Process

1. Update SDK changes in `packages/tracker/src/` and add regression coverage in `packages/tracker/tests/`.
2. Bump `"version"` in `packages/tracker/package.json` (and `TRACKER_SDK_VERSION` in `src/validation.js` / `src/browser/tracker.js` / `src/index.d.ts`), plus root `VERSION` / `CHANGELOG.md` for coordinated releases.
3. Run the full verification gate:
   `npm run build && npm test && npm run lint && npm run typecheck`.
4. Verify `dist/tracker.min.js` bundle size and zero-dependency guarantees.
5. Publish/upload `dist/tracker.min.js` to `https://cdn.webpulseanalytics.tech/tracker.js` with immutable cache headers or short-TTL edge invalidation, and deploy `@webpulse/server`.

### Breaking-Change Policy

`@webpulse/tracker` follows **Semantic Versioning (`MAJOR.MINOR.PATCH`)**:
- **Patch (`1.0.x`):** Bug fixes, transport hardening, deduplication refinements, and non-breaking security fixes.
- **Minor (`1.x.0`):** Additive options (`data-*` attributes, optional `tracker('init', id, opts)` fields, new helper exports) that remain 100% backwards-compatible with existing `window.tracker` and `window.tracker.q` embeds.
- **Major (`2.0.0+`):** Required only for changes that break `window.tracker`, `data-site`, `data-api`, event payload field semantics, or `/api/v1/track/*` transport contracts. Any breaking change requires:
  - A new major API/CDN path or versioned endpoint so existing `v1` customer `<script>` embeds remain unbroken during a deprecation window of at least **6 months**;
  - Advance changelog and dashboard deprecation notices before retiring legacy `/api/track/*` or `v1` behavior.
