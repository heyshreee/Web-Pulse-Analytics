import { DEVELOPMENT_ORIGINS, PRODUCTION_ORIGINS } from '@webpulse/constants';
import { normalizeOrigin } from '@webpulse/utilities';
import { env } from './env.js';

export { normalizeOrigin };

/**
 * Canonical production architecture origins for WebPulse Analytics:
 * - Marketing: https://webpulseanalytics.tech (and www)
 * - Stable V1: https://app.webpulseanalytics.tech
 * - Beta V2: https://beta.webpulseanalytics.tech
 * - Backend: https://api.webpulseanalytics.tech
 */
export const productionOrigins = [...PRODUCTION_ORIGINS];

const developmentOrigins = env.isProd ? [] : [...DEVELOPMENT_ORIGINS];

/**
 * Explicit allowlist for credentialed cross-origin requests.
 *
 * Never add a wildcard or a `*.vercel.app` pattern here: production auth cookies
 * use SameSite=None, so any origin on the list can read authenticated responses.
 * Add each preview URL individually (or use a dedicated preview environment).
 */
export const allowedOrigins = [
  ...new Set([
    ...(!env.cloudMode || process.env.WP_ENVIRONMENT === 'preview' ? [] : productionOrigins),
    ...env.frontendUrls.map((origin) => normalizeOrigin(origin)).filter(Boolean),
    ...developmentOrigins,
  ]),
];

export const isAllowedOrigin = (origin) => {
  if (!origin) return true; // server-to-server or same-origin requests
  return allowedOrigins.includes(normalizeOrigin(origin));
};

if (env.isProd && env.frontendUrls.length === 0) {
  console.warn(
    '[cors] No FRONTEND_URLS/FRONTEND_URL configured. Browser origins will be rejected.'
  );
}

export default { allowedOrigins, isAllowedOrigin, normalizeOrigin, productionOrigins };
