import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

test('Cloud session endpoints support a missing users.role without weakening authorization', async t => {
  const id = randomUUID();
  const projections = [];
  const missingRole = { code: '42703', message: 'column users.role does not exist' };
  let failure = missingRole;
  let fallbackFailure = null;
  let revoked = false;
  const rest = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const reply = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (url.pathname === '/rest/v1/user_sessions') {
      if (req.method === 'PATCH') return reply(204, null);
      return reply(200, [{ id, user_id: id, revoked_at: revoked ? new Date().toISOString() : null }]);
    }
    if (url.pathname !== '/rest/v1/users' || url.searchParams.get('id') !== 'eq.' + id) {
      return reply(400, { code: 'UNEXPECTED' });
    }
    const columns = url.searchParams.get('select');
    projections.push(columns);
    const error = columns.endsWith(',role') ? failure : fallbackFailure;
    if (error) return reply(400, error);
    // Even an unexpected role in the legacy response must never confer admin.
    return reply(200, { id, plan: 'pro', custom_limits: { projects: 8 }, role: 'admin' });
  });
  async function listen(server) {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    return 'http://127.0.0.1:' + server.address().port;
  }
  Object.assign(process.env, {
    NODE_ENV: 'test', CLOUD_MODE: 'true', BILLING_ENABLED: 'false', BILLING_HOLD: 'true',
    SUPABASE_URL: await listen(rest), SUPABASE_SERVICE_KEY: randomUUID(), JWT_SECRET: randomUUID(),
  });
  const { default: app } = await import('../src/app.js');
  const { generateToken } = await import('../src/utils/jwt.js');
  const { profileColumns } = await import('../src/utils/publicUser.js');
  const base = await listen(createServer(app())) + '/api/v1/';
  const token = generateToken(id);
  const get = path => fetch(base + path, { headers: { cookie: 'token=' + token } });
  const legacy = profileColumns + ',custom_limits';
  const full = legacy + ',role';

  for (const path of ['auth/me', 'auth/session']) {
    const response = await get(path);
    assert.equal(response.status, 200);
    const body = await response.json();
    if (path === 'auth/session') assert.equal(body.authenticated, true);
    const profile = body.user ?? body;
    assert.equal(profile.id, id);
    assert.equal(profile.platformAdmin, false);
    assert.equal(profile.entitlements.limits.projects, 8);
    assert.equal(profile.normalized_plan, 'pro');
    assert.equal('role' in profile || 'custom_limits' in profile, false);
  }
  assert.deepEqual(projections, [full, legacy, legacy]);
  assert.equal((await get('admin/coupons')).status, 403);

  fallbackFailure = { code: '42501', message: 'permission denied' };
  assert.equal((await get('auth/me')).status, 503);
  assert.equal((await get('auth/session')).status, 503);
  fallbackFailure = null;
  const later = Date.now() + 61_000;
  t.mock.method(Date, 'now', () => later);
  for (failure of [{ ...missingRole, code: '42501' }, { ...missingRole, message: 'column users.plan does not exist' }]) {
    const before = projections.length;
    assert.equal((await get('auth/me')).status, 503);
    assert.deepEqual(projections.slice(before), [full]);
  }
  failure = null;
  assert.equal((await (await get('auth/me')).json()).platformAdmin, true);
  revoked = true;
  const before = projections.length;
  assert.equal((await get('auth/me')).status, 401);
  assert.deepEqual(await (await get('auth/session')).json(), { authenticated: false, user: null });
  assert.equal(projections.length, before);
});
