import {
  API_V1_PREFIX,
  CANONICAL_DOMAINS,
  DEFAULT_DEV_URLS,
  ROOT_DOMAIN,
} from '@webpulse/constants';
import { clearSession, isLoggingOut, wasJustLoggedOut } from './auth';

export const getApiUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL?.trim();
  if (envUrl) {
    const base = envUrl.replace(/\/+$/, '');
    if (base.endsWith('/v1')) return base;
    if (base.endsWith('/api')) return `${base}/v1`;
    return `${base}${API_V1_PREFIX}`;
  }
  // Default to production backend API domain when hosted on webpulseanalytics.tech
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === ROOT_DOMAIN || window.location.hostname.endsWith(`.${ROOT_DOMAIN}`))
  ) {
    return `${CANONICAL_DOMAINS.API}${API_V1_PREFIX}`;
  }
  // Fallback for development with Vite proxy
  return API_V1_PREFIX;
};

/**
 * Socket.IO server URL. Prefer an explicit VITE_SOCKET_URL; otherwise derive it
 * from the API URL by removing the /api/v1 suffix. In local development the API
 * is proxied, so fall back to the backend dev server.
 */
export const getSocketUrl = () => {
  const explicit = import.meta.env.VITE_SOCKET_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');

  const apiUrl = getApiUrl();
  if (/^https?:\/\//i.test(apiUrl)) {
    return apiUrl
      .replace(/\/api\/v1\/?$/, '')
      .replace(/\/v1\/?$/, '')
      .replace(/\/api\/?$/, '');
  }

  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === ROOT_DOMAIN || window.location.hostname.endsWith(`.${ROOT_DOMAIN}`))
  ) {
    return CANONICAL_DOMAINS.API;
  }

  if (
    typeof window !== 'undefined' &&
    !['localhost', '127.0.0.1'].includes(window.location.hostname)
  ) {
    return window.location.origin;
  }

  return DEFAULT_DEV_URLS.API;
};

export const isSocketEnabled = () =>
  import.meta.env.VITE_ENABLE_SOCKET !== 'false';

const AUTH_PATHS = ['/login', '/register', '/verify-email', '/forgot-password', '/reset-password', '/auth/', '/share/'];

const API_URL = getApiUrl();

// Share only concurrent, identical dashboard reads. Never retain response data
// across requests or share caller-specific headers, abort signals or writes.
const pendingReads = new Map();
let blockedUntil = 0;

function rateLimitError(retryAt) {
  const error = new Error('Request limit reached. Please try again shortly.');
  error.status = 429;
  error.retryAt = retryAt;
  return error;
}

export function apiRequest(endpoint, options = {}) {
  if (endpoint.startsWith('/auth/') && options.method && options.method !== 'GET') {
    blockedUntil = 0;
  }
  if (options.method && options.method !== 'GET') pendingReads.clear();
  if (Object.keys(options).length || !/^\/(projects|analytics|usage|notifications)(?:[/?]|$)/.test(endpoint)) {
    return request(endpoint, options);
  }
  if (blockedUntil > Date.now()) return Promise.reject(rateLimitError(blockedUntil));
  blockedUntil = 0;
  if (!pendingReads.has(endpoint)) {
    const pending = request(endpoint, options).finally(() => {
      if (pendingReads.get(endpoint) === pending) pendingReads.delete(endpoint);
    });
    pendingReads.set(endpoint, pending);
  }
  return pendingReads.get(endpoint);
}

// Optional metrics can be unavailable, but throttling needs a visible retry.
export function optionalMetric(error) {
  if (error.status === 429) throw error;
  return null;
}

async function request(endpoint, options) {
  // These read-only requests need only the session cookie. Avoid an
  // OPTIONS round trip while retaining CSRF headers on every mutation.
  const simple = (!options.method || options.method === 'GET') &&
    ['/meta', '/analytics/dashboard-ranges', '/analytics/dashboard-ranges?initial=1'].includes(endpoint);
  const headers = simple ? options.headers : {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Pragma': 'no-cache',
    'Expires': '0',
    'X-Requested-With': 'XMLHttpRequest', // CSRF Protection
    ...options.headers,
  };

  // Keep the initial read identical to the credentialed preload in index.html.
  const path = simple && endpoint.startsWith('/analytics/dashboard-ranges')
    ? endpoint + (endpoint.includes('?') ? '&' : '?') + 'offset=' + (-new Date().getTimezoneOffset())
    : endpoint;
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    // The session lives in an HttpOnly cookie, so every request has to send
    // credentials. No auth token is ever read from or written to web storage.
    credentials: 'include',
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Request failed' }));
    const seconds = Number(response.headers?.get('Retry-After'));
    const limited = response.status === 429 && !endpoint.startsWith('/auth/');
    const retryAt = limited && seconds > 0 && Number.isFinite(seconds)
      ? Date.now() + seconds * 1000 : 0;
    if (limited && errorData?.error === 'API_RATE_LIMIT_EXCEEDED') {
      blockedUntil = Math.max(blockedUntil, retryAt);
    }
    const error = limited ? rateLimitError(retryAt) : new Error(errorData.error || 'Request failed');
    error.data = errorData;
    error.status = response.status;

    // The session expired or was revoked server-side. Drop the local flag
    // and send the visitor back to sign in — unless this *is* a sign-in
    // request or an intentional logout redirect is already in progress.
    if (response.status === 401 && !endpoint.startsWith('/auth/')) {
      clearSession();
      const onAuthPage =
        typeof window !== 'undefined' &&
        AUTH_PATHS.some((prefix) => window.location.pathname.startsWith(prefix));
      if (typeof window !== 'undefined' && !onAuthPage && !isLoggingOut() && !wasJustLoggedOut()) {
        const returnUrl = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.assign(`/login?returnUrl=${returnUrl}`);
      }
    }

    throw error;
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

let inFlightSessionProbe = null;

/**
 * Checks whether an active server cookie session exists without triggering HTTP 401
 * noise in the browser console. Concurrent mounts (including React StrictMode) share
 * a single in-flight request.
 */
export function probeSession() {
  if (!inFlightSessionProbe) {
    inFlightSessionProbe = apiRequest('/auth/session').finally(() => {
      inFlightSessionProbe = null;
    });
  }
  return inFlightSessionProbe;
}
