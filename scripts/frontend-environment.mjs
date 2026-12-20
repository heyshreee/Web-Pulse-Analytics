import { CANONICAL_DOMAINS as domains } from '@webpulse/constants';

const expected = {
  VITE_API_URL: domains.API,
  VITE_SOCKET_URL: domains.API,
  VITE_APP_URL: domains.APP_V1,
  VITE_V1_APP_URL: domains.APP_V1,
  VITE_V2_APP_URL: domains.APP_V2_BETA,
  VITE_MARKETING_URL: domains.MARKETING,
  VITE_CDN_URL: domains.CDN,
};

export function validateFrontend(env, stage, customOrigins = false) {
  for (const key of Object.keys(env)) {
    if (/^VITE_.*(SECRET|SERVICE_ROLE|SERVICE_KEY|PRIVATE_KEY|PASSWORD|REDIS|SUPABASE|TOKEN|RESEND)/i.test(key)) {
      throw Error('Remove server or database configuration from the browser build: ' + key);
    }
  }
  if (!stage || stage === 'development') return;
  if (!['production', 'preview'].includes(stage)) throw Error('Unknown deployment environment');
  const preview = stage === 'preview';
  const isolated = preview || customOrigins;
  const required = ['VITE_API_URL', 'VITE_MARKETING_URL', 'VITE_V1_APP_URL', 'VITE_V2_APP_URL', 'VITE_CDN_URL'];
  for (const [key, host] of Object.entries(expected)) {
    const value = env[key];
    if (!value && !(isolated && required.includes(key))) continue;
    let url;
    try { url = new URL(value); } catch { throw Error('Missing or invalid ' + key); }
    const paths = key === 'VITE_API_URL' ? ['/', '/api', '/api/v1'] : ['/'];
    if (url.hostname.endsWith('.') || url.protocol !== 'https:' || !paths.includes(url.pathname) ||
        (url.href !== value && url.origin !== value) || url.username || url.password || url.search || url.hash) {
      throw Error('Invalid deployment URL for ' + key);
    }
    const allowed = [host];
    if (key === 'VITE_SOCKET_URL') allowed.push('https://origin.webpulseanalytics.tech');
    if (['VITE_MARKETING_URL', 'VITE_CDN_URL'].includes(key)) allowed.push(domains.MARKETING_WWW);
    if (isolated ? /(^|\.)webpulseanalytics\.tech$/i.test(url.hostname) : !allowed.includes(url.origin)) {
      throw Error('Unexpected deployment origin for ' + key);
    }
  }
  if (isolated && env.VITE_APP_URL && env.VITE_APP_URL !== env.VITE_V1_APP_URL) {
    throw Error('Preview V1 addresses must agree');
  }
  if (isolated && env.VITE_RAZORPAY_KEY_ID && !env.VITE_RAZORPAY_KEY_ID.startsWith('rzp_test_')) {
    throw Error('Preview requires test payment credentials');
  }
}

export function deploymentGuard({ allowCustom = false } = {}) {
  let connections;

  return {
    name: 'webpulse-environment',
    apply: allowCustom ? undefined : 'build',
    configResolved(config) {
      if (config.command === 'serve') {
        validateFrontend(config.env, 'development');
        // Vite serves the source HTML in Compose. localhost CSP entries do
        // not cover an API or WebSocket listening on the numeric loopback.
        const { VITE_API_URL: api, VITE_SOCKET_URL: socket } = config.env;
        const sources = new Set();
        for (const value of [api, socket || api]) {
          if (!value || value.startsWith('/')) continue;
          const url = new URL(value);
          if (url.hostname !== '127.0.0.1' || !['http:', 'https:'].includes(url.protocol)) continue;
          sources.add(url.origin);
          if (value === (socket || api)) sources.add(url.origin.replace(/^http/, 'ws'));
        }
        connections = [...sources].join(' ');
        return;
      }
      const stage = process.env.VERCEL_ENV || process.env.WP_ENVIRONMENT;
      const custom = allowCustom && process.env.WP_ALLOW_CUSTOM_ORIGINS === 'true' && !process.env.VERCEL && !process.env.VERCEL_ENV;
      validateFrontend(config.env, stage || (custom ? 'production' : undefined), custom);
      if (allowCustom && (stage === 'preview' || (custom && stage !== 'development'))) {
        const api = new URL(config.env.VITE_API_URL).origin;
        const socket = new URL(config.env.VITE_SOCKET_URL || api).origin;
        connections = [...new Set([api, socket, socket.replace(/^https:/, 'wss:')])].join(' ');
      }
      if (stage === 'production' && !custom) {
        for (const [key, origin] of Object.entries(expected)) {
          // The marketing host serves the same SDK until the CDN alias is verified.
          config.env[key] ||= key === 'VITE_CDN_URL' ? domains.MARKETING_WWW : origin;
        }
      }
    },
    transformIndexHtml(html) {
      if (!connections) return html;
      return html.replace(/connect-src [^;]+;/, directive =>
        directive.replace('https://*.webpulseanalytics.tech wss://*.webpulseanalytics.tech https://webpulseanalytics.tech', connections)
      );
    },
  };
}
