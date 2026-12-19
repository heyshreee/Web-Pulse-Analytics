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
  // Canonical hosts retain their Cloud API. Other installs default to same-origin.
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

export function absoluteApiUrl() {
  const url = new URL(getApiUrl(), globalThis.location?.origin || DEFAULT_DEV_URLS.API);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid API URL');
  }
  return url.href.replace(/\/+$/, '');
}

const API_URL = getApiUrl();

export async function apiRequest(endpoint, options = {}) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Pragma': 'no-cache',
    'Expires': '0',
    'X-Requested-With': 'XMLHttpRequest', // CSRF Protection
    ...options.headers,
    'X-WebPulse-App': 'v2_beta',
  };

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
    // The session lives in an HttpOnly cookie, so every request has to send
    // credentials. No auth token is ever read from or written to web storage.
    credentials: 'include',
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Request failed' }));
    const error = new Error(errorData.error || 'Request failed');
    error.data = errorData;
    error.status = response.status;

    // The session expired or was revoked server-side. Drop the local flag
    // and send the visitor back to sign in — unless this is an auth endpoint
    // or an intentional logout redirect is already in progress.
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

