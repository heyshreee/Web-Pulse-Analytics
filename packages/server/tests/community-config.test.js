import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPublicConfig, normalizeDeploymentEnv, parseDeploymentConfig } from '../src/config/deployment.js';
import { runtimeConfig } from '../src/config/runtime.js';

test('standalone server aliases preserve deployment checks and keep credentials private', () => {
  const config = {
    CLOUD_MODE: 'false', NODE_ENV: 'production',
    AUTH_SECRET: 'session-fixture', SUPABASE_SERVICE_ROLE_KEY: 'service-fixture',
    APP_URL: 'https://app.example.org', API_URL: 'https://api.example.org',
  };
  const aliases = normalizeDeploymentEnv(config);
  assert.equal(aliases.JWT_SECRET, config.AUTH_SECRET);
  assert.equal(aliases.SUPABASE_SERVICE_KEY, config.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(normalizeDeploymentEnv({ ...config, JWT_SECRET: 'existing' }).JWT_SECRET, 'existing');
  assert.deepEqual(getPublicConfig(runtimeConfig(config).deployment), {
    cloudMode: false, billingEnabled: false, promotionsEnabled: false,
    projectLimitsEnabled: false, subscriptionLimitsEnabled: false,
  });
  assert.throws(() => parseDeploymentConfig({ ...config, APP_URL: 'https://app.webpulseanalytics.tech' }), /forbidden/);
  assert.throws(() => runtimeConfig({ ...config, API_URL: 'http://api.example.org' }), /protocol/);
});
