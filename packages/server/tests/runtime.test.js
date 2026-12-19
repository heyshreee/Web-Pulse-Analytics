import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.CLOUD_MODE = 'true';
process.env.JWT_SECRET ||= 'runtime-test-secret';
process.env.SUPABASE_URL ||= 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_KEY ||= 'runtime-test-service-key';

import { runtimeConfig } from '../src/config/runtime.js';

const prod = { NODE_ENV: 'production', CLOUD_MODE: 'true' };
const preview = {
  ...prod, WP_ENVIRONMENT: 'preview', FRONTEND_URL: 'https://dashboard.example.org',
  BACKEND_URL: 'https://api.example.org', SUPABASE_URL: 'https://preview.example.org',
};

test('persistent server protects the reset destination and production CORS configuration', () => {
  assert.equal(runtimeConfig(prod).cleanup, 'inline');
  assert.equal(runtimeConfig({ ...prod, FRONTEND_URL: 'https://app.webpulseanalytics.tech' }).tier, 'production');
  for (const overrides of [
    { VERCEL: '1' }, { FRONTEND_URL: 'https://old.vercel.app' },
    { FRONTEND_URLS: 'https://app.webpulseanalytics.tech,https://old.vercel.app' },
    { BACKEND_URL: 'http://localhost:3000' }, { WP_ENVIRONMENT: 'development' },
  ]) assert.throws(() => runtimeConfig({ ...prod, ...overrides }));
});

test('preview rejects production destinations and live payment configuration', () => {
  assert.equal(runtimeConfig(preview).tier, 'preview');
  for (const overrides of [
    { SUPABASE_URL: 'https://brjltpxgthgjiaufycvc.supabase.co' },
    { FRONTEND_URL: 'https://app.webpulseanalytics.tech' },
    { FRONTEND_URLS: 'https://beta.webpulseanalytics.tech' },
    { COOKIE_DOMAIN: '.webpulseanalytics.tech' }, { RAZORPAY_KEY_ID: 'live' },
  ]) assert.throws(() => runtimeConfig({ ...preview, ...overrides }));
});

test('distributed sockets require TLS, shared quotas and a separate cleanup owner', () => {
  const config = {
    ...prod, WP_SOCKET_REDIS_URL: 'rediss://redis.example.org',
    WP_REDIS_REST_URL: 'https://limits.example.org', WP_REDIS_REST_TOKEN: 'fixture',
    WP_CLEANUP_MODE: 'external',
  };
  assert.equal(runtimeConfig(config).socketUrl, config.WP_SOCKET_REDIS_URL);
  for (const key of ['WP_CLEANUP_MODE', 'WP_REDIS_REST_URL', 'WP_REDIS_REST_TOKEN']) {
    assert.throws(() => runtimeConfig({ ...config, [key]: '' }));
  }
  assert.throws(() => runtimeConfig({ ...config, WP_SOCKET_REDIS_URL: 'redis://redis.example.org' }));
});

Object.assign(process.env, {
  NODE_ENV: 'test', SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_SERVICE_KEY: 'offline-only', JWT_SECRET: 'offline-only',
});

test('cleanup skips overlapping intervals and drains before shutdown', async t => {
  const { scheduleCleanup } = await import('../src/services/cleanup.js');
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { promise, resolve } = Promise.withResolvers();
  let calls = 0;
  const stop = scheduleCleanup(() => {
    calls++;
    return promise;
  }, 50);
  t.mock.timers.tick(50);
  await Promise.resolve();
  t.mock.timers.tick(100);
  await Promise.resolve();
  assert.equal(calls, 1);
  const draining = stop();
  assert.ok(draining instanceof Promise);
  resolve();
  await draining;
  t.mock.timers.tick(100);
  await Promise.resolve();
  assert.equal(calls, 1);
});

test('retention stops before deleting data when the owner plan cannot be read', async t => {
  const { default: db } = await import('../src/config/supabase.js');
  const { cleanupExpiredData } = await import('../src/services/retention.service.js');
  t.mock.method(db, 'rpc', async () => ({ error: new Error('RPC unavailable') }));
  const tables = [];
  t.mock.method(db, 'from', table => {
    tables.push(table);
    if (table === 'projects') return { select: async () => ({ data: [{ id: 'p', owner_id: 'u' }] }) };
    return {
      select() { return this; },
      eq() { return this; },
      async maybeSingle() { return { error: new Error('Plan unavailable') }; },
    };
  });
  await assert.rejects(cleanupExpiredData(), /Retention RPC unavailable/);
  assert.deepEqual(tables, []);
});
