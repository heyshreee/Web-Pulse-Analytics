import { test } from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import '../../../scripts/acceptance/local-environment.mjs';

test('restricted checks isolate dependency errors and timeouts from liveness', async (t) => {
  let mode = 200;
  const reads = [];
  const backend = createServer((req, res) => {
    reads.push([req.method, req.url, req.headers.authorization]);
    if (mode === 0 && req.url.includes('projects')) return;
    res.writeHead(mode || 200, { 'x-private': 'internal-only' });
    res.end();
  }).listen(0, '127.0.0.1');
  await once(backend, 'listening');
  const token = 'd'.repeat(40);
  Object.assign(process.env, {
    CLOUD_MODE: 'true',
    BILLING_HOLD: 'true',
    BILLING_ENABLED: 'false',
    JWT_SECRET: 'test-only-secret',
    SUPABASE_URL: 'http://127.0.0.1:' + backend.address().port,
    SUPABASE_SERVICE_KEY: 'app-secret',
    WP_PLATFORM_DIAGNOSTIC_TOKEN: token,
    WP_PLATFORM_READ_KEY: 'read-only',
  });
  const { default: createApp } = await import('../src/app.js');
  async function launch() {
    const app = createApp().listen(0, '127.0.0.1');
    await once(app, 'listening');
    t.after(() => {
      app.closeAllConnections();
      app.close();
    });
    return 'http://127.0.0.1:' + app.address().port;
  }
  t.after(() => {
    backend.closeAllConnections();
    backend.close();
  });
  const disabled = await launch();
  assert.equal((await fetch(disabled + '/health/live')).status, 404);
  process.env.WP_PLATFORM_DIAGNOSTICS = 'true';
  const base = await launch();
  const headers = { authorization: 'Bearer ' + token };
  const ready = () => fetch(base + '/health/ready', { headers });
  for (const bad of [
    {},
    { authorization: 'Bearer ' + 'a'.repeat(40) },
    { ...headers, cookie: 'session=tenant' },
  ]) {
    assert.equal((await fetch(base + '/health/ready', { headers: bad })).status, 403);
  }
  assert.equal(reads.length, 0);
  const healthy = await ready();
  assert.equal(healthy.status, 200);
  assert.deepEqual((await healthy.json()).data, {
    authentication: 'ok',
    database: 'ok',
    billing: 'ok',
    ingestion: 'ok',
  });
  assert.equal(reads.length, 2);
  for (const [method, path, auth] of reads) {
    assert.equal(method, 'HEAD');
    assert.match(path, /^\/rest\/v1\/(projects|user_sessions)\?select=id&limit=1$/);
    assert.equal(auth, 'Bearer read-only');
  }
  for (mode of [403, 503, 0]) {
    const count = reads.length;
    const start = Date.now();
    const pending = ready();
    const live = await fetch(base + '/health/live', { headers });
    assert.deepEqual(await live.json(), { success: true, data: { live: true } });
    const response = await pending;
    assert.equal(reads.length - count, 2);
    assert.ok(Date.now() - start < 3000);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.deepEqual(body.details, {
      database: mode === 403 ? 'unknown' : 'failed',
      authentication: mode === 0 ? 'ok' : mode === 403 ? 'unknown' : 'failed',
      billing: 'ok',
      ingestion: 'ok',
    });
    assert.doesNotMatch(JSON.stringify(body), /app-secret|read-only|internal-only|127\.0|user_sessions/);
  }
});
