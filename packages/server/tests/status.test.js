import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';

Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_SECRET: 'status-local-tests',
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_SERVICE_KEY: 'test-only',
  CLOUD_MODE: 'true',
  FRONTEND_URL: 'http://localhost:5173',
});
delete process.env.WP_STATUS_ENABLED;
const { default: createApp } = await import('../src/app.js');
const { env } = await import('../src/config/env.js');
const { default: db } = await import('../src/config/supabase.js');
const { generateToken, generateResetToken } = await import('../src/utils/jwt.js');

test('status routing enforces edition, feature, active session, surface, CSRF and rate limits', async (t) => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const user = { id: randomUUID(), plan: 'nano', custom_limits: { features: { status_pages: false } } };
  const session = { expires_at: new Date(Date.now() + 60000), revoked_at: null };
  let queries = 0;
  t.mock.method(db, 'from', (table) => {
    assert.ok(['users', 'user_sessions'].includes(table));
    queries++;
    return {
      select() {
        return this;
      },
      limit() {
        return {};
      },
      update() {
        return this;
      },
      eq() {
        return this;
      },
      maybeSingle() {
        return { data: session };
      },
      single() {
        return { data: user };
      },
    };
  });
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1/';
  const cookie = 'token=' + generateToken(user.id);
  const request = (headers = {}, method = 'GET', path = 'status/pages') => fetch(base + path, { headers, method });
  assert.equal((await request({ cookie })).status, 404);
  process.env.WP_STATUS_ENABLED = 'true';
  env.cloudMode = false;
  for (const headers of [{}, { cookie }, { cookie, 'X-WebPulse-App': 'v2_beta' }]) {
    assert.equal((await request(headers)).status, 404);
  }
  assert.equal((await request({}, 'GET', 'public/status/example')).status, 404);
  assert.equal(queries, 0);
  env.cloudMode = true;
  assert.equal((await request()).status, 401);
  assert.equal((await request({ cookie }, 'POST')).status, 403);
  for (const token of [generateToken(user.id, { expiresIn: -1 }), generateResetToken(user.id)]) {
    assert.equal((await request({ Authorization: 'Bearer ' + token })).status, 401);
  }
  session.revoked_at = new Date();
  assert.equal((await request({ cookie })).status, 401);
  session.revoked_at = null;
  session.expires_at = new Date(0);
  assert.equal((await request({ cookie })).status, 401);
  session.expires_at = new Date(Date.now() + 60000);
  assert.equal((await (await request({ cookie })).json()).code, 'FEATURE_LOCKED');
  user.custom_limits.features.status_pages = true;
  assert.equal(
    (await (await request({ cookie, 'X-WebPulse-App': 'v2_beta' })).json()).code,
    'SURFACE_ACCESS_DENIED',
  );
  user.custom_limits.api_requests_per_minute = 1;
  assert.equal((await request({ cookie })).status, 429);
});
