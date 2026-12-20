/**
 * Centralized, typed access to environment variables.
 * Fails fast (with a clear message) only for variables that are
 * required for the server to boot.
 */
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANONICAL_DOMAINS, DEFAULT_DEV_PORTS, DEFAULT_DEV_URLS } from '@webpulse/constants';
import { getPublicConfig, normalizeDeploymentEnv, parseDeploymentConfig } from './deployment.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

const config = normalizeDeploymentEnv(process.env);
const read = (key, required = false) => {
  const value = config[key];
  if (required && !value?.trim()) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
};

const splitOrigins = (value) =>
  (value || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const isProdEnv = process.env.NODE_ENV === 'production';
const deployment = parseDeploymentConfig(process.env);

const readPositiveInt = (key, fallback) => {
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

if (process.env.NODE_ENV !== 'test') {
  console.info('[WebPulse] Deployment mode:', JSON.stringify(getPublicConfig(deployment)));
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: isProdEnv,
  cloudMode: deployment.cloudMode,
  deployment,
  port: Number(process.env.PORT || DEFAULT_DEV_PORTS.API),
  frontendUrl: (
    read('FRONTEND_URL') || read('V1_FRONTEND_URL') || splitOrigins(read('FRONTEND_URLS'))[0] ||
    (isProdEnv && deployment.cloudMode ? CANONICAL_DOMAINS.APP_V1 : DEFAULT_DEV_URLS.APP_V1)
  ).replace(/\/+$/, ''),
  backendUrl: (
    read('BACKEND_URL') ||
    (isProdEnv && deployment.cloudMode ? CANONICAL_DOMAINS.API : DEFAULT_DEV_URLS.API)
  ).replace(/\/+$/, ''),
  cookieDomain: read('COOKIE_DOMAIN') || undefined,
  // Trusted browser origins for credentialed API and Socket.IO requests.
  // FRONTEND_URLS is the preferred comma-separated list; the single-URL
  // variables remain supported for existing deployments.
  frontendUrls: [
    ...splitOrigins(process.env.FRONTEND_URLS),
    ...splitOrigins(config.FRONTEND_URL),
    ...splitOrigins(process.env.V1_FRONTEND_URL),
    ...splitOrigins(process.env.V2_FRONTEND_URL),
    ...splitOrigins(process.env.MARKETING_FRONTEND_URL),
  ],
  jwtSecret: read('JWT_SECRET', true),
  supabaseUrl: read('SUPABASE_URL', true),
  supabaseServiceKey: read('SUPABASE_SERVICE_KEY', true),
  razorpayKeyId: read('RAZORPAY_KEY_ID'),
  razorpayWebhookSecret: read('RAZORPAY_WEBHOOK_SECRET'),
  razorpayKeySecret: read('RAZORPAY_KEY_SECRET'),
  resendApiKey: read('RESEND_API_KEY'),
  resendFromEmail: read('RESEND_FROM_EMAIL'),
  supportEmail: read('SUPPORT_EMAIL'),
  privacyEmail: read('PRIVACY_EMAIL'),
  googleClientId: read('GOOGLE_CLIENT_ID'),
  googleClientSecret: read('GOOGLE_CLIENT_SECRET'),
  cloudinaryCloudName: read('CLOUDINARY_CLOUD_NAME'),
  cloudinaryApiKey: read('CLOUDINARY_API_KEY'),
  cloudinaryApiSecret: read('CLOUDINARY_API_SECRET'),
  telegramBotToken: read('TELEGRAM_BOT_TOKEN'),
  communityApiRpm: readPositiveInt('COMMUNITY_API_RPM', 1200),
  communityIngestionEps: readPositiveInt('COMMUNITY_INGESTION_EPS', 250),
  communityIngestionBurst: readPositiveInt('COMMUNITY_INGESTION_BURST', 500),
  get strictOriginVerification() {
    return process.env.STRICT_ORIGIN_VERIFICATION === 'true';
  },
  get requireApiKeyForAnalytics() {
    return process.env.REQUIRE_API_KEY_FOR_ANALYTICS === 'true';
  },
};

export default env;
