/**
 * Helper to determine default base URL based on runtime environment.
 * Delegates canonical domain & env fallback resolution to `@webpulse/utilities`.
 */
import { getCanonicalAppUrl as sharedGetCanonicalAppUrl } from '@webpulse/utilities';

function readViteUrlEnv() {
  return {
    NODE_ENV: import.meta.env.PROD ? 'production' : undefined,
    VITE_V1_APP_URL: import.meta.env.VITE_V1_APP_URL,
    VITE_V2_APP_URL: import.meta.env.VITE_V2_APP_URL,
    VITE_APP_URL: import.meta.env.VITE_APP_URL,
    VITE_MARKETING_URL: import.meta.env.VITE_MARKETING_URL,
    VITE_API_URL: import.meta.env.VITE_API_URL,
    VITE_CDN_URL: import.meta.env.VITE_CDN_URL,
  };
}

export function getCanonicalAppUrl(type = 'v1', options = {}) {
  return sharedGetCanonicalAppUrl(type, {
    ...options,
    env: options.env ?? readViteUrlEnv(),
  });
}

export const API_DOMAIN = getCanonicalAppUrl('api').replace(/\/api(?:\/v1)?$/, '');
export const TRACKER_URL = getCanonicalAppUrl('cdn') + '/tracker.js';
