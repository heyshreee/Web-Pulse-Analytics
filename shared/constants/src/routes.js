/**
 * Canonical API route paths, public tracking endpoints, and tracking/API key
 * validation constants for WebPulse Analytics.
 */

export const API_PREFIX = '/api';
export const API_V1_PREFIX = '/api/v1';

export const TRACKING_ROUTES = Object.freeze({
  V1_BASE: '/api/v1/track',
  V1_SCRIPT: '/api/v1/track/script.js',
  V1_TRACKER_JS: '/api/v1/track/tracker.js',
  V1_SITE_SCRIPT: '/api/v1/track/:siteId/script.js',
  V1_EVENTS: '/api/v1/track/events',
  V1_SITE: '/api/v1/track/:siteId',
  ANALYTICS_COUNT: '/api/v1/analytics/count',
  LEGACY_BASE: '/api/track',
  LEGACY_SCRIPT: '/api/track/script.js',
  LEGACY_TRACKER_JS: '/api/track/tracker.js',
  LEGACY_SITE_SCRIPT: '/api/track/:siteId/script.js',
  LEGACY_EVENTS: '/api/track/events',
  LEGACY_SITE: '/api/track/:siteId',
});

export const PUBLIC_TRACKING_PATH_PREFIXES = Object.freeze([
  TRACKING_ROUTES.LEGACY_BASE,
  TRACKING_ROUTES.V1_BASE,
  TRACKING_ROUTES.ANALYTICS_COUNT,
]);

export const API_ROUTES = Object.freeze({
  AUTH: Object.freeze({
    BASE: '/api/v1/auth',
    LOGIN: '/api/v1/auth/login',
    REGISTER: '/api/v1/auth/register',
    LOGOUT: '/api/v1/auth/logout',
    SESSION: '/api/v1/auth/session',
    ME: '/api/v1/auth/me',
    VERIFY_EMAIL: '/api/v1/auth/verify-email',
    RESEND_VERIFICATION: '/api/v1/auth/resend-verification',
    FORGOT_PASSWORD: '/api/v1/auth/forgot-password',
    RESET_PASSWORD: '/api/v1/auth/reset-password',
    GOOGLE_LOGIN: '/api/v1/auth/google-login',
    SURFACE_ACCESS: '/api/v1/auth/surface-access',
  }),
  PROJECTS: '/api/v1/projects',
  ANALYTICS: '/api/v1/analytics',
  USAGE: '/api/v1/usage',
  PLANS: '/api/v1/plans',
  PAYMENT: '/api/v1/payment',
  USER: '/api/v1/user',
  NOTIFICATIONS: '/api/v1/notifications',
  ACTIVITY: '/api/v1/activity',
  AUDIT_LOGS: '/api/v1/audit-logs',
  ALPHA: '/api/v1/alpha',
  META: '/api/v1/meta',
});

export const TRACKING_ID_PREFIX = 'trk_';
export const API_KEY_PREFIX = 'wpk_';
export const WEBHOOK_SECRET_PREFIX = 'whsec_';
export const MAX_LEGACY_TRACKING_IDS = 5;

export const ALLOWED_TRACK_SITE_VALUES = Object.freeze(['auto']);

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const TRACKING_ID_REGEX =
  /^(?:trk_[A-Za-z0-9_-]{6,64}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export const SECRET_API_KEY_REGEX = /^wpk_[A-Za-z0-9_-]{16,128}$/;

export const SAFE_API_KEY_REGEX = /^[A-Za-z0-9_-]{4,128}$/;
