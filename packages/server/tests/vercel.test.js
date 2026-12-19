import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runtimeConfig } from '../src/config/runtime.js';
import { windowStore } from '../src/services/windowStore.js';

const config = {
  NODE_ENV: 'production', CLOUD_MODE: 'true', WP_RUNTIME: 'vercel-functions', VERCEL: '1', VERCEL_ENV: 'production',
  FRONTEND_URL: 'https://app.webpulseanalytics.tech', BACKEND_URL: 'https://api.webpulseanalytics.tech',
  SUPABASE_URL: 'https://example.supabase.co', WP_SOCKET_REDIS_URL: 'rediss://cache.example.org',
  WP_REDIS_REST_URL: 'https://cache.example.org', WP_REDIS_REST_TOKEN: 'dummy',
  WP_CLEANUP_MODE: 'external'
};

test('Functions require explicit opt-in, shared infrastructure and a separate cleanup owner', () => {
  assert.equal(runtimeConfig(config).cleanup, 'external');
  for (const key of ['WP_RUNTIME', 'WP_SOCKET_REDIS_URL', 'WP_REDIS_REST_URL',
    'WP_REDIS_REST_TOKEN', 'WP_CLEANUP_MODE', 'BACKEND_URL', 'FRONTEND_URL']) {
    assert.throws(() => runtimeConfig({ ...config, [key]: undefined }));
  }
  assert.throws(() => runtimeConfig({ ...config, VERCEL_ENV: 'preview' }));
  assert.throws(() => runtimeConfig({ ...config, WP_SOCKET_REDIS_URL: 'redis://localhost' }));
});

test('distributed counters use separate opaque keys and fail closed on missing expiry', async () => {
  const commands = [];
  const request = async (_, options) => {
    commands.push(JSON.parse(options.body));
    return Response.json({ result: [2, commands.length > 2 ? -1 : 500] });
  };
  for (const scope of ['auth', 'credential']) {
    const store = windowStore(scope, config, request);
    store.init({ windowMs: 900000 });
    assert.equal((await store.increment('visitor@example.org')).totalHits, 2);
  }
  assert.notEqual(commands[0][3], commands[1][3]);
  assert.equal(commands[0][4], 900000);
  assert.ok(!JSON.stringify(commands).includes('visitor@example.org'));
  await assert.rejects(windowStore('auth', config, request).increment('visitor'), /Invalid counter/);
  assert.equal(windowStore('auth', {}), undefined);
});

test('HTTP gateway preserves both API families and never rewrites to itself', () => {
  const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const gateway = read('../../../infra/vercel-proxy/vercel.json');
  const rule = gateway.rewrites.find(r => r.source === '/api/:path*');
  assert.equal(rule.destination, 'https://origin.webpulseanalytics.tech/api/:path*');
  assert.deepEqual(read('../vercel.json').rewrites, [{ source: '/(.*)', destination: '/api/index' }]);
});
