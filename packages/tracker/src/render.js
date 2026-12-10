import { existsSync, readFileSync } from 'node:fs';
import {
  DEFAULT_API_BASE_URL,
  assertValidApiBaseUrl,
  assertValidTrackingId,
  safeJsonLiteral,
} from './validation.js';

let cachedSourceFallback = null;

function readPrebuiltBundle(minified) {
  if (minified && typeof __WEBPULSE_PREBUILT_TRACKER_MIN_JS__ === 'string') {
    return __WEBPULSE_PREBUILT_TRACKER_MIN_JS__;
  }
  if (!minified && typeof __WEBPULSE_PREBUILT_TRACKER_JS__ === 'string') {
    return __WEBPULSE_PREBUILT_TRACKER_JS__;
  }

  const fileName = minified ? 'tracker.min.js' : 'tracker.js';
  const candidates = [
    new URL(`../dist/${fileName}`, import.meta.url),
    new URL(`./${fileName}`, import.meta.url),
  ];

  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) {
        return readFileSync(candidate, 'utf8');
      }
    } catch {
      // Try next path
    }
  }

  return null;
}

function buildSourceFallback() {
  if (cachedSourceFallback) return cachedSourceFallback;
  const trackerSource = readFileSync(new URL('./browser/tracker.js', import.meta.url), 'utf8');
  const stripped = trackerSource.replace(/^export\s+/gm, '');
  cachedSourceFallback = `${stripped}
var __wpBootstrap = typeof __WEBPULSE_BOOTSTRAP__ !== 'undefined' ? __WEBPULSE_BOOTSTRAP__ : undefined;
if (typeof window !== 'undefined') {
  installTracker(
    window,
    typeof document !== 'undefined' ? document : null,
    typeof navigator !== 'undefined' ? navigator : null,
    __wpBootstrap
  );
}`;
  return cachedSourceFallback;
}

/**
 * Returns the raw standalone browser bundle (unminified or minified IIFE).
 */
export function getTrackerBundleSync({ minified = true } = {}) {
  const prebuilt = readPrebuiltBundle(Boolean(minified));
  if (prebuilt) {
    return prebuilt;
  }
  return `(function () {\n${buildSourceFallback()}\n})();`;
}

/**
 * Renders an XSS-safe browser tracking script with validated trackingId and apiBaseUrl.
 *
 * - `trackingId` may be `undefined`, `null`, or `""` for generic unconfigured script routes
 *   (`/api/v1/track/script.js`), or must pass strict tracking ID validation (`trk_...`, UUID,
 *   `"auto"`, or `wpk_...`).
 * - `apiBaseUrl` defaults to `DEFAULT_API_BASE_URL` when omitted (`undefined`), or must pass
 *   strict `http://` / `https://` origin validation (and optional `allowedOrigins` check).
 */
export function renderTrackerScript(options = {}) {
  const {
    trackingId,
    apiBaseUrl = DEFAULT_API_BASE_URL,
    minified = true,
    allowedOrigins,
  } = options || {};

  let normalizedTrackingId = '';
  if (trackingId !== undefined && trackingId !== null && trackingId !== '') {
    normalizedTrackingId = assertValidTrackingId(trackingId);
  }

  const normalizedApiBaseUrl = assertValidApiBaseUrl(apiBaseUrl, { allowedOrigins });
  const bundleCode = getTrackerBundleSync({ minified }).trim();
  const bootstrapLiteral = safeJsonLiteral({
    trackingId: normalizedTrackingId,
    apiBaseUrl: normalizedApiBaseUrl,
  });

  return `(function(__WEBPULSE_BOOTSTRAP__){\n${bundleCode}\n})(${bootstrapLiteral});\n`;
}
