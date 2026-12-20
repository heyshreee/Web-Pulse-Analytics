import { CANONICAL_DOMAINS } from '@webpulse/constants';
import { normalizeDeploymentEnv, parseDeploymentConfig } from './deployment.js';

function requireUrl(value, protocols, key) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Invalid ' + key); }
  if (!protocols.includes(url.protocol)) throw new Error('Invalid protocol for ' + key);
  return url;
}

// Validate the actual listener separately from offline build verification.
export function runtimeConfig(config) {
  config = normalizeDeploymentEnv(config);
  const deployment = parseDeploymentConfig(config);
  const hosted = config.VERCEL === '1' || ['production', 'preview'].includes(config.VERCEL_ENV);
  const functions = config.WP_RUNTIME === 'vercel-functions';
  if (hosted !== functions || (config.WP_RUNTIME && !functions && config.WP_RUNTIME !== 'persistent')) {
    throw new Error('Explicit runtime selection required for Vercel');
  }
  const prod = config.NODE_ENV === 'production';
  const tier = config.WP_ENVIRONMENT || (prod ? 'production' : 'development');
  if (functions && (!prod || config.VERCEL_ENV !== tier || !config.WP_SOCKET_REDIS_URL ||
      !config.FRONTEND_URL || !config.BACKEND_URL || !config.SUPABASE_URL)) {
    throw new Error('Functions require matching deployment tier, explicit origins and distributed sockets');
  }
  const validTiers = prod ? ['production', 'preview'] : ['development'];
  if (!validTiers.includes(tier)) {
    throw new Error('Invalid WP_ENVIRONMENT for NODE_ENV');
  }
  if (prod && !deployment.cloudMode) {
    for (const key of ['FRONTEND_URL', 'BACKEND_URL']) {
      const url = requireUrl(config[key], ['https:'], key);
      if (url.origin !== config[key].replace(/\/$/, '')) throw new Error('Invalid ' + key);
    }
  }
  if (tier === 'production' && deployment.cloudMode) {
    for (const [key, expected] of [['FRONTEND_URL', CANONICAL_DOMAINS.APP_V1], ['BACKEND_URL', CANONICAL_DOMAINS.API]]) {
      if (config[key] && config[key] !== expected && config[key] !== expected + '/') {
        throw new Error(key + ' must match the canonical production origin');
      }
    }
  }
  if (prod) {
    const trusted = [CANONICAL_DOMAINS.APP_V1, CANONICAL_DOMAINS.APP_V2_BETA,
      CANONICAL_DOMAINS.MARKETING, CANONICAL_DOMAINS.MARKETING_WWW];
    for (const name of ['FRONTEND_URLS', 'V1_FRONTEND_URL', 'V2_FRONTEND_URL', 'MARKETING_FRONTEND_URL']) {
      for (const origin of (config[name] || '').split(',').map(item => item.trim()).filter(Boolean)) {
        const url = requireUrl(origin, ['https:'], name);
        if (url.hostname.endsWith('.') || url.origin !== origin) {
          throw new Error('Unexpected trusted browser origin for ' + name);
        }
        if (deployment.cloudMode && (tier === 'production' ? !trusted.includes(origin)
          : /(^|\.)webpulseanalytics\.tech$/.test(url.hostname))) {
          throw new Error('Unexpected trusted browser origin for ' + name);
        }
      }
    }
  }
  if (tier === 'preview') {
    for (const key of ['FRONTEND_URL', 'BACKEND_URL', 'SUPABASE_URL']) {
      const url = requireUrl(config[key], ['https:'], key);
      if (url.hostname.endsWith('.') || url.origin !== config[key] || /(^|\.)webpulseanalytics\.tech$/.test(url.hostname) ||
          url.hostname === 'brjltpxgthgjiaufycvc.supabase.co') {
        throw new Error('Use an isolated preview origin for ' + key);
      }
    }
    if (config.COOKIE_DOMAIN || (config.RAZORPAY_KEY_ID && !config.RAZORPAY_KEY_ID.startsWith('rzp_test_'))) {
      throw new Error('Preview requires host-only cookies and test payments');
    }
  }

  if (config.WP_LOCAL_REDIS_URL) {
    if (functions || deployment.cloudMode || config.WP_REDIS_REST_URL || config.WP_REDIS_REST_TOKEN) {
      throw new Error('Local Redis requires standalone Community mode without a REST store');
    }
    requireUrl(config.WP_LOCAL_REDIS_URL, ['redis:', 'rediss:'], 'WP_LOCAL_REDIS_URL');
  }
  const socketUrl = config.WP_SOCKET_REDIS_URL;
  const cleanup = config.WP_CLEANUP_MODE || 'inline';
  if (!['inline', 'external'].includes(cleanup)) throw new Error('Invalid WP_CLEANUP_MODE');
  if (Boolean(config.WP_REDIS_REST_URL) !== Boolean(config.WP_REDIS_REST_TOKEN)) {
    throw new Error('Configure both shared rate limit settings');
  }
  if (config.WP_REDIS_REST_URL) requireUrl(config.WP_REDIS_REST_URL, ['https:'], 'WP_REDIS_REST_URL');
  if (socketUrl) {
    requireUrl(socketUrl, prod ? ['rediss:'] : ['redis:', 'rediss:'], 'WP_SOCKET_REDIS_URL');
    if (cleanup !== 'external' || !config.WP_REDIS_REST_URL) {
      throw new Error('Distributed sockets require external cleanup and shared rate limits');
    }
  }
  return { socketUrl, tier, cleanup, deployment };
}
