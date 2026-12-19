import test from 'node:test';
import assert from 'node:assert/strict';
import { runtimeConfig } from '../src/config/runtime.js';
import { sharedLimit } from '../src/services/sharedLimits.js';

test('local Redis is exclusive to standalone Community limits', async () => {
  const local = { NODE_ENV: 'test', CLOUD_MODE: 'false', WP_LOCAL_REDIS_URL: 'redis://redis:6379' };
  assert.equal(runtimeConfig(local).deployment.cloudMode, false);
  for (const extra of [
    { CLOUD_MODE: 'true' }, { WP_RUNTIME: 'vercel-functions' },
    { WP_REDIS_REST_URL: 'https://example.test', WP_REDIS_REST_TOKEN: 'dummy' },
    { WP_LOCAL_REDIS_URL: 'https://example.test' },
  ]) assert.throws(() => runtimeConfig({ ...local, ...extra }));
  for (const value of ['true', ' TRUE ']) {
    await assert.rejects(sharedLimit('local', 2, 0, { ...local, CLOUD_MODE: value }), /unavailable/);
  }
});
