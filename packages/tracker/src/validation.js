export const TRACKER_SDK_VERSION = '1.0.0';
export const SUPPORTED_API_VERSION = 'v1';
export const DEFAULT_API_BASE_URL = 'https://api.webpulseanalytics.tech/api/v1';
export const CDN_TRACKER_URL = 'https://cdn.webpulseanalytics.tech/tracker.js';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TRK_ID_REGEX = /^trk_[A-Za-z0-9_-]{2,64}$/;
export const WPK_KEY_REGEX = /^wpk_[A-Za-z0-9_-]{4,128}$/;
const SAFE_PATH_REGEX = /^(\/[A-Za-z0-9._~-]*)*$/;

export class TrackerValidationError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'TrackerValidationError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Validates a WebPulse tracking ID / site identifier.
 * Supported formats:
 * - "auto" (verified-origin automatic lookup)
 * - "trk_..." public tracking IDs
 * - UUID v1-v5 project identifiers
 * - "wpk_..." API keys (when explicitly passed)
 */
export function validateTrackingId(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return { valid: false, error: 'Tracking ID must be a non-empty string' };
  }

  if (/\s/.test(value)) {
    return { valid: false, error: 'Tracking ID must not contain whitespace' };
  }

  if (value === 'auto') {
    return { valid: true, trackingId: 'auto', kind: 'auto' };
  }

  if (UUID_REGEX.test(value)) {
    return { valid: true, trackingId: value, kind: 'uuid' };
  }

  if (TRK_ID_REGEX.test(value)) {
    return { valid: true, trackingId: value, kind: 'trk' };
  }

  if (WPK_KEY_REGEX.test(value)) {
    return { valid: true, trackingId: value, kind: 'wpk' };
  }

  return {
    valid: false,
    error: 'Tracking ID must be "auto", a UUID, or a valid trk_/wpk_ identifier',
  };
}

export function isValidTrackingId(value) {
  return validateTrackingId(value).valid;
}

export function assertValidTrackingId(value) {
  const result = validateTrackingId(value);
  if (!result.valid) {
    throw new TrackerValidationError(result.error, 'INVALID_TRACKING_ID', 400);
  }
  return result.trackingId;
}

function normalizeOriginAllowlist(allowedOrigins) {
  if (!Array.isArray(allowedOrigins) || allowedOrigins.length === 0) {
    return null;
  }

  const normalized = new Set();
  for (const entry of allowedOrigins) {
    if (typeof entry !== 'string' || !entry.trim()) continue;
    try {
      const parsed = new URL(entry.trim());
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        normalized.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore invalid allowlist entries
    }
  }
  return normalized;
}

/**
 * Validates that apiBaseUrl uses an explicit http:// or https:// origin,
 * contains no credentials, query string, hash, or unsafe path characters,
 * and (when provided) matches the configured origin allowlist.
 */
export function validateApiBaseUrl(value, options = {}) {
  if (typeof value !== 'string' || value.length === 0) {
    return { valid: false, error: 'API base URL must be a non-empty string' };
  }

  if (value !== value.trim() || /\s/.test(value)) {
    return { valid: false, error: 'API base URL must not contain whitespace' };
  }

  if (!/^https?:\/\//i.test(value)) {
    return { valid: false, error: 'API base URL must start with http:// or https://' };
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { valid: false, error: 'Invalid API base URL format' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only http:// and https:// origins are allowed' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Credentials are not allowed in API base URL' };
  }

  if (parsed.search || parsed.hash) {
    return { valid: false, error: 'Query strings and fragments are not allowed in API base URL' };
  }

  const cleanPathname = parsed.pathname.replace(/\/+$/, '');
  if (cleanPathname && !SAFE_PATH_REGEX.test(cleanPathname)) {
    return { valid: false, error: 'API base URL path contains disallowed characters' };
  }

  const canonicalOrigin = parsed.origin.toLowerCase();
  const allowlist = normalizeOriginAllowlist(options.allowedOrigins);
  if (allowlist && !allowlist.has(canonicalOrigin)) {
    return {
      valid: false,
      error: `API base URL origin "${canonicalOrigin}" is not in allowedOrigins`,
    };
  }

  return {
    valid: true,
    origin: canonicalOrigin,
    apiBaseUrl: `${canonicalOrigin}${cleanPathname}`,
  };
}

export function isValidApiBaseUrl(value, options = {}) {
  return validateApiBaseUrl(value, options).valid;
}

export function assertValidApiBaseUrl(value, options = {}) {
  const result = validateApiBaseUrl(value, options);
  if (!result.valid) {
    throw new TrackerValidationError(result.error, 'INVALID_API_BASE_URL', 400);
  }
  return result.apiBaseUrl;
}

/**
 * Serializes a value as a JavaScript literal via JSON.stringify while escaping
 * HTML/script-breakout and line-separator code points.
 */
export function safeJsonLiteral(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
