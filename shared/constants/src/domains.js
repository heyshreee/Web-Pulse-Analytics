/**
 * Canonical domains, production/development origins, and trusted hosts
 * for WebPulse Analytics.
 */

export const ROOT_DOMAIN = 'webpulseanalytics.tech';

export const CANONICAL_DOMAINS = Object.freeze({
  MARKETING: 'https://webpulseanalytics.tech',
  MARKETING_WWW: 'https://www.webpulseanalytics.tech',
  APP_V1: 'https://app.webpulseanalytics.tech',
  APP_V2_BETA: 'https://beta.webpulseanalytics.tech',
  API: 'https://api.webpulseanalytics.tech',
  CDN: 'https://cdn.webpulseanalytics.tech',
  CDN_TRACKER_URL: 'https://cdn.webpulseanalytics.tech/tracker.js',
});

export const DEFAULT_DEV_PORTS = Object.freeze({
  V1: 5173,
  MARKETING: 5174,
  V2: 5175,
  V1_PREVIEW: 4173,
  MARKETING_PREVIEW: 4174,
  V2_PREVIEW: 4175,
  API: 3000,
});

export const DEFAULT_DEV_URLS = Object.freeze({
  MARKETING: `http://localhost:${DEFAULT_DEV_PORTS.MARKETING}`,
  APP_V1: `http://localhost:${DEFAULT_DEV_PORTS.V1}`,
  APP_V2_BETA: `http://localhost:${DEFAULT_DEV_PORTS.V2}`,
  API: `http://localhost:${DEFAULT_DEV_PORTS.API}`,
});

export const PRODUCTION_ORIGINS = Object.freeze([
  CANONICAL_DOMAINS.MARKETING,
  CANONICAL_DOMAINS.MARKETING_WWW,
  CANONICAL_DOMAINS.APP_V1,
  CANONICAL_DOMAINS.APP_V2_BETA,
  CANONICAL_DOMAINS.API,
]);

export const DEVELOPMENT_ORIGINS = Object.freeze([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:5175',
  'http://127.0.0.1:5175',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:4174',
  'http://127.0.0.1:4174',
  'http://localhost:4175',
  'http://127.0.0.1:4175',
]);

export const TRUSTED_HOSTS_LIST = Object.freeze([
  'localhost',
  '127.0.0.1',
  'webpulseanalytics.tech',
  'www.webpulseanalytics.tech',
  'app.webpulseanalytics.tech',
  'beta.webpulseanalytics.tech',
  'api.webpulseanalytics.tech',
]);

export const TRUSTED_HOSTS = new Set(TRUSTED_HOSTS_LIST);
