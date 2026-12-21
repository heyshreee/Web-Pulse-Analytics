import {
  CANONICAL_DOMAINS,
  DEFAULT_DEV_URLS,
  DEVELOPMENT_ORIGINS,
  PRODUCTION_ORIGINS,
  ROOT_DOMAIN,
  TRUSTED_HOSTS,
} from '@webpulse/constants';

/** Map a WebPulse docs route to its public destination, keeping article anchors. */
export function documentationUrl(route = '/docs') {
  const path = route.replace(/^\/docs\/?(?=[?#]|$)/, '/');
  return 'https://www.docs.webpulseanalytics.tech' + path;
}

const DOMAIN_HOST_REGEX =
  /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const IPV4_REGEX = /^(\d{1,3}\.){3}\d{1,3}$/;
const CONTROL_OR_BACKSLASH_REGEX = /[\u0000-\u001f\u007f\\]/;

function isValidHostname(hostname) {
  if (!hostname || typeof hostname !== 'string') return false;
  const lower = hostname.toLowerCase();
  if (lower === 'localhost') return true;
  if (IPV4_REGEX.test(lower)) {
    return lower.split('.').every((octet) => {
      const n = Number(octet);
      return Number.isInteger(n) && n >= 0 && n <= 255;
    });
  }
  return DOMAIN_HOST_REGEX.test(lower);
}

function isProdWebPulseHostname(hostname) {
  if (!hostname || typeof hostname !== 'string') return false;
  const lower = hostname.toLowerCase();
  return lower === ROOT_DOMAIN || lower.endsWith(`.${ROOT_DOMAIN}`);
}

function readEnvValue(env, keys) {
  if (!env || typeof env !== 'object') return '';
  for (const key of keys) {
    const val = env[key];
    if (typeof val === 'string' && val.trim() !== '') {
      return val.trim();
    }
  }
  return '';
}

function hasHostInCollection(collection, hostname) {
  if (!collection) return false;
  if (collection instanceof Set) return collection.has(hostname);
  if (Array.isArray(collection)) return collection.includes(hostname);
  return false;
}

export function stripTrailingSlashes(value) {
  let end = value.length;
  while (end && value[end - 1] === '/') end--;
  return value.slice(0, end);
}

/**
 * Normalizes a browser Origin string by trimming whitespace and trailing slashes,
 * and canonicalizing pure HTTP(S) origins (lowercase scheme/host, default port stripped).
 * Strings containing paths, query parameters, or fragments are not stripped down to an origin.
 */
export function normalizeOrigin(origin) {
  if (typeof origin !== 'string') return '';
  const trimmed = stripTrailingSlashes(origin.trim());
  if (!trimmed) return '';

  if (/^https?:\/\//i.test(trimmed) && !trimmed.includes('?') && !trimmed.includes('#')) {
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        !parsed.username &&
        !parsed.password &&
        parsed.pathname === '/'
      ) {
        return parsed.origin;
      }
    } catch {
      return trimmed;
    }
  }

  return trimmed;
}

/**
 * Strictly validates that a value is a pure `http://` or `https://` origin
 * with no wildcards, whitespace, credentials, path, query, or fragment.
 */
export function isValidHttpOrigin(value) {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('*') || /\s/.test(trimmed)) return false;
  if (!/^https?:\/\//i.test(trimmed)) return false;
  if (trimmed.includes('?') || trimmed.includes('#')) return false;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) return false;

  return isValidHostname(parsed.hostname);
}

/**
 * Checks whether an origin is trusted for credentialed API requests or redirects.
 */
export function isTrustedOrigin(origin, options = {}) {
  const {
    allowEmpty = false,
    extraOrigins = [],
    trustedHosts = TRUSTED_HOSTS,
    includeDevOrigins = true,
  } = options;

  if (!origin || typeof origin !== 'string') {
    return Boolean(allowEmpty);
  }

  const trimmed = origin.trim();
  if (!trimmed) return Boolean(allowEmpty);
  if (!isValidHttpOrigin(trimmed)) return false;

  const normalized = normalizeOrigin(trimmed);
  if (PRODUCTION_ORIGINS.includes(normalized)) return true;
  if (includeDevOrigins && DEVELOPMENT_ORIGINS.includes(normalized)) return true;

  for (const candidate of extraOrigins) {
    if (typeof candidate === 'string' && normalizeOrigin(candidate) === normalized) {
      return true;
    }
  }

  const parsed = new URL(normalized);
  const hostname = parsed.hostname.toLowerCase();
  if (hasHostInCollection(trustedHosts, hostname)) {
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return Boolean(includeDevOrigins);
    }
    return parsed.protocol === 'https:';
  }

  return false;
}

/**
 * Validates a post-auth return URL to prevent open-redirect vulnerabilities.
 * Accepts relative application paths (disallowing `//` and backslash tricks)
 * or explicit HTTP(S) URLs on the current origin or a trusted WebPulse host.
 */
export function getSafeReturnUrl(target, fallback = '/dashboard', currentOriginOrOptions) {
  if (!target || typeof target !== 'string') return fallback;
  const trimmed = target.trim();
  if (!trimmed || CONTROL_OR_BACKSLASH_REGEX.test(trimmed)) return fallback;

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return fallback;
    try {
      const check = new URL(trimmed, 'http://localhost');
      if (check.origin !== 'http://localhost') return fallback;
      return trimmed;
    } catch {
      return fallback;
    }
  }

  if (!/^https?:\/\//i.test(trimmed)) return fallback;

  const opts =
    typeof currentOriginOrOptions === 'string'
      ? { currentOrigin: currentOriginOrOptions }
      : currentOriginOrOptions && typeof currentOriginOrOptions === 'object'
        ? currentOriginOrOptions
        : {};

  const windowOrigin =
    typeof globalThis.window !== 'undefined' ? globalThis.window.location?.origin : undefined;
  const currentOrigin = opts.currentOrigin ?? windowOrigin;
  const trustedHosts = opts.trustedHosts ?? TRUSTED_HOSTS;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return fallback;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return fallback;
  if (parsed.username || parsed.password) return fallback;

  if (currentOrigin && parsed.origin === normalizeOrigin(currentOrigin)) {
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hasHostInCollection(trustedHosts, hostname)) {
    if (parsed.protocol === 'https:' || hostname === 'localhost' || hostname === '127.0.0.1') {
      return `${parsed.origin}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  }

  return fallback;
}

/**
 * Resolves the canonical WebPulse application URL (`v1`, `v2`/`beta`, `marketing`, `api`, `cdn`)
 * from explicit environment overrides, browser hostname, or production/dev defaults.
 */
export function getCanonicalAppUrl(type = 'v1', options = {}) {
  const env = options?.env || {};
  let isProdDomain;

  if (typeof options?.isProdDomain === 'boolean') {
    isProdDomain = options.isProdDomain;
  } else if (typeof options?.hostname === 'string') {
    isProdDomain = isProdWebPulseHostname(options.hostname);
  } else if (typeof globalThis.window !== 'undefined' && globalThis.window.location?.hostname) {
    isProdDomain = isProdWebPulseHostname(String(globalThis.window.location.hostname));
  } else {
    isProdDomain = env.NODE_ENV === 'production';
  }

  const targetType = String(type || 'v1').trim().toLowerCase();

  let resolved;
  if (targetType === 'v2' || targetType === 'beta') {
    resolved =
      readEnvValue(env, ['VITE_V2_APP_URL', 'V2_FRONTEND_URL']) ||
      (isProdDomain ? CANONICAL_DOMAINS.APP_V2_BETA : DEFAULT_DEV_URLS.APP_V2_BETA);
  } else if (targetType === 'marketing') {
    resolved =
      readEnvValue(env, ['VITE_MARKETING_URL', 'MARKETING_FRONTEND_URL']) ||
      (isProdDomain ? CANONICAL_DOMAINS.MARKETING : DEFAULT_DEV_URLS.MARKETING);
  } else if (targetType === 'api') {
    resolved =
      readEnvValue(env, ['VITE_API_URL', 'BACKEND_URL']) ||
      (isProdDomain ? CANONICAL_DOMAINS.API : DEFAULT_DEV_URLS.API);
  } else if (targetType === 'cdn') {
    resolved = readEnvValue(env, ['VITE_CDN_URL']) || CANONICAL_DOMAINS.CDN;
  } else {
    resolved =
      readEnvValue(env, ['VITE_V1_APP_URL', 'VITE_APP_URL', 'V1_FRONTEND_URL', 'FRONTEND_URL']) ||
      (isProdDomain ? CANONICAL_DOMAINS.APP_V1 : DEFAULT_DEV_URLS.APP_V1);
  }

  return stripTrailingSlashes(resolved);
}
