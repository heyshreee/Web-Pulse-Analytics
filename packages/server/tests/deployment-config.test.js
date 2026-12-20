import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-secret';
process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_KEY = 'test-only-service-key';
process.env.FRONTEND_URL = 'https://console.example.org';
process.env.FRONTEND_URLS = 'http://localhost:5173';
delete process.env.RESEND_API_KEY;
delete process.env.CLOUD_MODE;
delete process.env.BILLING_ENABLED;
delete process.env.BILLING_HOLD;
delete process.env.RAZORPAY_KEY_ID;
delete process.env.RAZORPAY_KEY_SECRET;

const { parseDeploymentConfig, getPublicConfig, hasManagedCloudIndicators } = await import('../src/config/deployment.js');
const { runtimeConfig } = await import('../src/config/runtime.js');
const { env } = await import('../src/config/env.js');
const { default: razorpayClient } = await import('../src/config/razorpay.js');
const { default: createApp } = await import('../src/app.js');

const startServer = async (t) => {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => {
    server.closeAllConnections?.();
    return new Promise((resolve) => server.close(resolve));
  });
  return `http://127.0.0.1:${server.address().port}`;
};

test('missing CLOUD_MODE defaults to Community mode and returns frozen capabilities', () => {
  const cfg = parseDeploymentConfig({});
  assert.deepEqual(cfg, {
    cloudMode: false,
    billingEnabled: false,
    promotionsEnabled: false,
    subscriptionLimitsEnabled: false,
    projectLimitsEnabled: false,
  });
  assert.equal(Object.isFrozen(cfg), true);
  assert.throws(() => {
    cfg.cloudMode = true;
  }, TypeError);
});

test('explicit CLOUD_MODE=false and CLOUD_MODE=true resolve expected capabilities', () => {
  const community = parseDeploymentConfig({ CLOUD_MODE: 'false' });
  assert.deepEqual(community, {
    cloudMode: false,
    billingEnabled: false,
    promotionsEnabled: false,
    subscriptionLimitsEnabled: false,
    projectLimitsEnabled: false,
  });

  const cloud = parseDeploymentConfig({ CLOUD_MODE: 'true' });
  assert.deepEqual(cloud, {
    cloudMode: true,
    billingEnabled: false,
    promotionsEnabled: false,
    subscriptionLimitsEnabled: true,
    projectLimitsEnabled: true,
  });
});

test('malformed CLOUD_MODE, BILLING_ENABLED, and BILLING_HOLD values fail startup validation', () => {
  for (const bad of ['1', '0', 'yes', 'community', 'cloud', 'invalid']) {
    assert.throws(() => parseDeploymentConfig({ CLOUD_MODE: bad }), /Invalid CLOUD_MODE/);
  }
  assert.throws(() => parseDeploymentConfig({ CLOUD_MODE: 'true', BILLING_ENABLED: 'yes' }), /Invalid BILLING_ENABLED/);
  assert.throws(() => parseDeploymentConfig({ CLOUD_MODE: 'true', BILLING_HOLD: '1' }), /Invalid BILLING_HOLD/);
});

test('managed deployment safeguards block missing or false CLOUD_MODE', () => {
  const managedSamples = [
    { WP_MANAGED: 'true' },
    { COOKIE_DOMAIN: '.webpulseanalytics.tech' },
    { FRONTEND_URL: 'https://app.webpulseanalytics.tech' },
    { BACKEND_URL: 'https://api.webpulseanalytics.tech' },
    { SUPABASE_URL: 'https://brjltpxgthgjiaufycvc.supabase.co' },
    { VERCEL_PROJECT_PRODUCTION_URL: 'api.webpulseanalytics.tech' },
  ];

  for (const sample of managedSamples) {
    assert.equal(hasManagedCloudIndicators(sample), true);
    assert.throws(() => parseDeploymentConfig(sample), /CLOUD_MODE must be explicitly set to true/);
    assert.throws(
      () => parseDeploymentConfig({ ...sample, CLOUD_MODE: 'false' }),
      /CLOUD_MODE=false is forbidden/
    );
    assert.equal(parseDeploymentConfig({ ...sample, CLOUD_MODE: 'true' }).cloudMode, true);
  }

  assert.throws(
    () => runtimeConfig({ NODE_ENV: 'production', WP_ENVIRONMENT: 'production', WP_MANAGED: 'true' }),
    /CLOUD_MODE must be explicitly set to true/
  );
});

test('billing hold and missing Razorpay credentials keep billingEnabled and promotionsEnabled false in Cloud mode', () => {
  // Missing BILLING_ENABLED
  const noFlag = parseDeploymentConfig({
    CLOUD_MODE: 'true',
    RAZORPAY_KEY_ID: 'rzp_test_1',
    RAZORPAY_KEY_SECRET: 'sec_1',
  });
  assert.equal(noFlag.billingEnabled, false);
  assert.equal(noFlag.promotionsEnabled, false);
  assert.equal(noFlag.subscriptionLimitsEnabled, true);
  assert.equal(noFlag.projectLimitsEnabled, true);

  // Explicit BILLING_HOLD=true overrides BILLING_ENABLED=true
  const held = parseDeploymentConfig({
    CLOUD_MODE: 'true',
    BILLING_ENABLED: 'true',
    BILLING_HOLD: 'true',
    RAZORPAY_KEY_ID: 'rzp_test_1',
    RAZORPAY_KEY_SECRET: 'sec_1',
  });
  assert.equal(held.billingEnabled, false);
  assert.equal(held.promotionsEnabled, false);

  // Missing Razorpay secret keeps billing disabled
  const missingSecret = parseDeploymentConfig({
    CLOUD_MODE: 'true',
    BILLING_ENABLED: 'true',
    BILLING_HOLD: 'false',
    RAZORPAY_KEY_ID: 'rzp_test_1',
  });
  assert.equal(missingSecret.billingEnabled, false);

  // Active billing only when all conditions hold
  const active = parseDeploymentConfig({
    CLOUD_MODE: 'true',
    BILLING_ENABLED: 'true',
    BILLING_HOLD: 'false',
    RAZORPAY_KEY_ID: 'rzp_test_1',
    RAZORPAY_KEY_SECRET: 'sec_1',
  });
  assert.equal(active.billingEnabled, true);
  assert.equal(active.promotionsEnabled, true);
});

test('Community startup succeeds without Razorpay credentials and remains immutable after startup', () => {
  assert.equal(env.cloudMode, false);
  assert.equal(razorpayClient, null);
  assert.equal(Object.isFrozen(env.deployment), true);

  const prev = process.env.CLOUD_MODE;
  process.env.CLOUD_MODE = 'true';
  try {
    assert.equal(env.cloudMode, false);
    assert.equal(env.deployment.cloudMode, false);
  } finally {
    if (prev === undefined) delete process.env.CLOUD_MODE;
    else process.env.CLOUD_MODE = prev;
  }
});

test('GET /api/config returns public capabilities only, sets no-store cache, and resists browser overrides or mutations', async (t) => {
  const base = await startServer(t);

  const res = await fetch(`${base}/api/config?cloudMode=true&billingEnabled=true`, {
    headers: {
      'X-Cloud-Mode': 'true',
      'X-Deployment-Mode': 'cloud',
      Cookie: 'cloudMode=true; billingEnabled=true',
    },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');

  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), [
    'billingEnabled',
    'cloudMode',
    'projectLimitsEnabled',
    'promotionsEnabled',
    'subscriptionLimitsEnabled',
  ]);
  assert.deepEqual(body, getPublicConfig(env.deployment));
  assert.equal(body.cloudMode, false);

  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const mutRes = await fetch(`${base}/api/config`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ cloudMode: true, billingEnabled: true }),
    });
    assert.equal(mutRes.status, 404);
  }
});

test('Cloud distinguishes V1 and Beta origins sharing a hostname', async t => {
  const { detectRequestedSurface } = await import('../src/middlewares/entitlements.js');
  const previous = process.env.V2_FRONTEND_URL;
  t.after(() => {
    if (previous === undefined) delete process.env.V2_FRONTEND_URL;
    else process.env.V2_FRONTEND_URL = previous;
  });
  const detect = headers => detectRequestedSurface({ headers });
  for (const host of ['localhost', '127.0.0.1']) {
    process.env.V2_FRONTEND_URL = 'http://' + host + ':18175/';
    assert.equal(detect({ origin: 'http://' + host + ':18173' }), 'v1');
    assert.equal(detect({ referer: 'http://' + host + ':18175/dashboard' }), 'v2_beta');
    assert.equal(detect({ origin: 'http://' + host + ':5175' }), 'v2_beta');
    assert.equal(detect({ origin: 'http://' + host + ':18173', 'x-webpulse-app': 'v2' }), 'v2_beta');
  }
  assert.equal(detect({ origin: 'https://beta.webpulseanalytics.tech' }), 'v2_beta');
});

test('production tier alone does not identify a managed deployment', () => {
  const prod = { NODE_ENV: 'production', WP_ENVIRONMENT: 'production', FRONTEND_URL: 'https://app.example.org',
    BACKEND_URL: 'https://api.example.org', SUPABASE_URL: 'https://db.example.org' };
  assert.equal(runtimeConfig(prod).deployment.cloudMode, false);
  assert.equal(runtimeConfig({ ...prod, CLOUD_MODE: 'false', VERCEL_ENV: 'production', WP_RUNTIME: 'vercel-functions',
    WP_SOCKET_REDIS_URL: 'rediss://redis.example.org', WP_REDIS_REST_URL: 'https://limits.example.org',
    WP_REDIS_REST_TOKEN: 'fixture', WP_CLEANUP_MODE: 'external' }).deployment.cloudMode, false);
  assert.equal(hasManagedCloudIndicators({ FRONTEND_URL: 'https://webpulseanalytics.tech.example.org' }), false);
  for (const invalid of [{ VERCEL_ENV: 'bad' }, { WP_ENVIRONMENT: 'bad' }, { WP_MANAGED: 'no' },
    { FRONTEND_URL: 'https://*.example.org' }, { BACKEND_URL: 'https://example.org/webpulseanalytics.tech' }]) {
    assert.throws(() => parseDeploymentConfig(invalid), /Invalid/);
  }
});

test('Community credentialed requests accept the installation and reject official Cloud origins', async t => {
  const base = await startServer(t);
  const { isAllowedOrigin } = await import('../src/config/origins.js');
  for (const origin of ['https://console.example.org','https://app.webpulseanalytics.tech','https://beta.webpulseanalytics.tech',
    'https://webpulseanalytics.tech','https://console.example.org.attacker.test','null']) {
    const allowed = origin === 'https://console.example.org';
    assert.equal(isAllowedOrigin(origin), allowed);
    const response = await fetch(base + '/api/v1/auth/session', { headers: { origin } });
    assert.equal(response.headers.get('access-control-allow-origin'), allowed ? origin : null);
    assert.equal(response.headers.get('access-control-expose-headers'), allowed ? 'Retry-After' : null);
    assert.equal(response.status, allowed ? 200 : 403);
  }
});

test('Production billing stays disabled even if flags and dummy credentials are supplied', () => {
  const flags = { CLOUD_MODE: 'true', BILLING_ENABLED: 'true', BILLING_HOLD: 'false',
    RAZORPAY_KEY_ID: 'rzp_test_fixture', RAZORPAY_KEY_SECRET: 'dummy' };
  for (const key of ['NODE_ENV','WP_ENVIRONMENT','VERCEL_ENV']) {
    const config = parseDeploymentConfig({ ...flags, [key]: 'production' });
    assert.equal(config.billingEnabled, false);
    assert.equal(config.promotionsEnabled, false);
  }
  assert.equal(parseDeploymentConfig({ ...flags, PROMOTIONS_ENABLED: 'false' }).promotionsEnabled, false);
});

test('A missing email provider cannot activate or silently register an account', async t => {
  const { default: db } = await import('../src/config/supabase.js');
  const from = t.mock.method(db, 'from', () => { throw new Error('Unexpected database write'); });
  const base = await startServer(t);
  const response = await fetch(base + '/api/v1/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ email: 'account@example.org', password: 'dummy-password' }),
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'EMAIL_UNAVAILABLE');
  assert.equal(from.mock.callCount(), 0);
});

test('production prerequisites are independent of the release lock', async () => {
  const { productionBillingReady } = await import('../src/config/deployment.js');
  const fixture = {
    NODE_ENV: 'production', WP_ENVIRONMENT: 'production', WP_MANAGED: 'true',
    CLOUD_MODE: 'true', BILLING_ENABLED: 'true', BILLING_HOLD: 'false',
    SUPABASE_URL: 'https://brjltpxgthgjiaufycvc.supabase.co',
    RAZORPAY_KEY_ID: 'rzp_live_dummy', RAZORPAY_KEY_SECRET: 'dummy',
    RAZORPAY_WEBHOOK_SECRET: 'dummy-webhook',
  };
  assert.equal(productionBillingReady(fixture), true);
  assert.equal(parseDeploymentConfig(fixture).billingEnabled, false);
  assert.equal(parseDeploymentConfig(fixture).promotionsEnabled, false);
  for (const key of Object.keys(fixture)) {
    assert.equal(productionBillingReady({ ...fixture, [key]: '' }), false, key);
  }
  for (const override of [{ VERCEL_ENV: 'preview' }, { BILLING_HOLD: 'true' },
    { RAZORPAY_WEBHOOK_SECRET: 'dummy' }, { RAZORPAY_KEY_ID: 'rzp_test_dummy' }]) {
    assert.equal(productionBillingReady({ ...fixture, ...override }), false);
  }
});
