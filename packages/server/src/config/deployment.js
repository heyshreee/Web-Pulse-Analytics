const MANAGED_SUPABASE_HOST = 'brjltpxgthgjiaufycvc.supabase.co';

export function normalizeDeploymentEnv(source) {
  const config = { ...source };
  for (const [key, alias] of [
    ['JWT_SECRET', 'AUTH_SECRET'],
    ['SUPABASE_SERVICE_KEY', 'SUPABASE_SERVICE_ROLE_KEY'],
    ['FRONTEND_URL', 'APP_URL'],
    ['BACKEND_URL', 'API_URL'],
  ]) {
    if (!config[key] && config[alias]) config[key] = config[alias];
  }
  return config;
}

const URL_INDICATOR_KEYS = [
  'FRONTEND_URL',
  'BACKEND_URL',
  'V1_FRONTEND_URL',
  'V2_FRONTEND_URL',
  'MARKETING_FRONTEND_URL',
  'FRONTEND_URLS',
  'COOKIE_DOMAIN',
];

function readTrimmed(sourceEnv, key) {
  const raw = sourceEnv?.[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

function parseBooleanFlag(sourceEnv, key) {
  const raw = readTrimmed(sourceEnv, key);
  if (!raw) return undefined;
  const normalized = raw.toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  throw new Error(`Invalid ${key} value. Supported values: true, false`);
}

export function hasManagedCloudIndicators(sourceEnv = process.env) {
  let managed = parseBooleanFlag(sourceEnv, 'WP_MANAGED') === true;
  for (const key of [...URL_INDICATOR_KEYS, 'SUPABASE_URL', 'VERCEL_PROJECT_PRODUCTION_URL']) {
    for (const entry of readTrimmed(sourceEnv, key).split(',').map(s => s.trim()).filter(Boolean)) {
      const value = ['COOKIE_DOMAIN', 'VERCEL_PROJECT_PRODUCTION_URL'].includes(key)
        ? 'https://' + entry.replace(/^\./, '') : entry;
      let url;
      try { url = new URL(value); } catch { throw new Error('Invalid ' + key); }
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
          url.hostname.includes('*') || url.pathname !== '/' || url.search || url.hash) {
        throw new Error('Invalid ' + key);
      }
      const host = url.hostname.replace(/\.$/, '');
      if (host === MANAGED_SUPABASE_HOST || /(^|\.)webpulseanalytics\.tech$/.test(host)) managed = true;
    }
  }
  return managed;
}

// Release lock is intentionally independent of environment flags. Lifting it
// requires a separately reviewed change after the hosted ledger is verified.
const productionBillingReleased = false;

export function productionBillingReady(config) {
  const secret = readTrimmed(config, 'RAZORPAY_KEY_SECRET');
  const webhook = readTrimmed(config, 'RAZORPAY_WEBHOOK_SECRET');
  return config.NODE_ENV === 'production' && config.WP_ENVIRONMENT === 'production' &&
    (!config.VERCEL_ENV || config.VERCEL_ENV === 'production') &&
    parseBooleanFlag(config, 'WP_MANAGED') === true &&
    parseBooleanFlag(config, 'CLOUD_MODE') === true &&
    parseBooleanFlag(config, 'BILLING_ENABLED') === true &&
    parseBooleanFlag(config, 'BILLING_HOLD') === false &&
    config.SUPABASE_URL === 'https://' + MANAGED_SUPABASE_HOST &&
    /^rzp_live_[A-Za-z0-9]+$/.test(readTrimmed(config, 'RAZORPAY_KEY_ID')) &&
    Boolean(secret && webhook && secret !== webhook);
}

export function parseDeploymentConfig(sourceEnv = process.env) {
  sourceEnv = normalizeDeploymentEnv(sourceEnv);
  for (const key of ['WP_ENVIRONMENT', 'VERCEL_ENV']) {
    const tier = readTrimmed(sourceEnv, key);
    if (tier && !['production', 'preview', 'development'].includes(tier)) throw new Error('Invalid ' + key);
  }
  const parsedCloudMode = parseBooleanFlag(sourceEnv, 'CLOUD_MODE');
  const managed = hasManagedCloudIndicators(sourceEnv);

  let cloudMode;
  if (parsedCloudMode === undefined) {
    if (managed) {
      throw new Error('CLOUD_MODE must be explicitly set to true on official managed deployments');
    }
    cloudMode = false;
  } else if (parsedCloudMode === false) {
    if (managed) {
      throw new Error('CLOUD_MODE=false is forbidden on official managed deployments');
    }
    cloudMode = false;
  } else {
    cloudMode = true;
  }

  const billingEnabledFlag = parseBooleanFlag(sourceEnv, 'BILLING_ENABLED');
  const billingHoldFlag = parseBooleanFlag(sourceEnv, 'BILLING_HOLD');

  const hasRazorpayCredentials = Boolean(
    readTrimmed(sourceEnv, 'RAZORPAY_KEY_ID') &&
    readTrimmed(sourceEnv, 'RAZORPAY_KEY_SECRET')
  );

  const testBilling = Boolean(
    cloudMode &&
    sourceEnv.NODE_ENV !== 'production' &&
    readTrimmed(sourceEnv, 'WP_ENVIRONMENT') !== 'production' &&
    readTrimmed(sourceEnv, 'VERCEL_ENV') !== 'production' &&
    readTrimmed(sourceEnv, 'RAZORPAY_KEY_ID').startsWith('rzp_test_') &&
    billingEnabledFlag === true &&
    billingHoldFlag !== true &&
    hasRazorpayCredentials
  );

  const billingEnabled = testBilling || (productionBillingReleased && productionBillingReady(sourceEnv));
  const promotionsEnabled = parseBooleanFlag(sourceEnv, 'PROMOTIONS_ENABLED') !== false && billingEnabled;
  return Object.freeze({
    cloudMode,
    billingEnabled,
    promotionsEnabled,
    subscriptionLimitsEnabled: cloudMode,
    projectLimitsEnabled: cloudMode,
  });
}

export function getPublicConfig(deploymentConfig) {
  return Object.freeze({
    cloudMode: Boolean(deploymentConfig?.cloudMode),
    billingEnabled: Boolean(deploymentConfig?.billingEnabled),
    promotionsEnabled: Boolean(deploymentConfig?.promotionsEnabled),
    subscriptionLimitsEnabled: Boolean(deploymentConfig?.subscriptionLimitsEnabled),
    projectLimitsEnabled: Boolean(deploymentConfig?.projectLimitsEnabled),
  });
}
