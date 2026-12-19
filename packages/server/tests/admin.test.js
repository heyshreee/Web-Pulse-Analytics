import assert from 'node:assert/strict';
import test from 'node:test';

Object.assign(process.env, {
  NODE_ENV: 'test',
  CLOUD_MODE: 'true',
  BILLING_ENABLED: 'true',
  BILLING_HOLD: 'false',
  PROMOTIONS_ENABLED: 'true',
  RAZORPAY_KEY_ID: 'rzp_test_isolated',
  RAZORPAY_KEY_SECRET: 'dummy',
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_SERVICE_KEY: 'dummy',
  JWT_SECRET: 'dummy-local',
});

const { default: db } = await import('../src/config/supabase.js');
const { default: app } = await import('../src/app.js');
const { default: gateway } = await import('../src/config/razorpay.js');
const { generateToken } = await import('../src/utils/jwt.js');

test('admin checks stored role and validates promotions before any mutation', async (t) => {
  const user = { id: '00000000-0000-4000-8000-000000000001', name: 'Owner', plan: 'pro' };
  const orders = t.mock.method(gateway.orders, 'create', () => {
    throw new Error('Unexpected order');
  });
  t.mock.method(db, 'from', (table) => ({
    select() {
      return this;
    },
    limit() {
      return this;
    },
    eq(key, value) {
      if (table === 'users') {
        assert.equal(key, 'id');
        assert.equal(value, user.id);
        if (this.patch) Object.assign(user, this.patch);
      }
      return this;
    },
    update(patch) {
      this.patch = patch;
      return this;
    },
    insert() {
      return this;
    },
    single() {
      return { data: table === 'users' ? user : {} };
    },
    maybeSingle() {
      return { data: { user_id: user.id, revoked_at: null } };
    },
  }));
  const server = app().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const token = generateToken(user.id);
  const post = (path, body, method = 'POST') =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/v1/' + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const writes = [];
  t.mock.method(db, 'rpc', (name, args) => {
    assert.equal(name, 'manage_promotion');
    writes.push(args);
    return { data: user.id };
  });
  const coupon = { code: 'sale', discountType: 'percentage', discountValue: 10 };
  for (const role of ['user', 'owner', undefined]) {
    user.role = role;
    assert.equal((await post('admin/coupons', { ...coupon, role: 'admin' })).status, 403);
  }
  user.role = 'admin';
  const profile = await (await post('auth/me',undefined,'GET')).json();
  assert.equal(profile.platformAdmin,true);
  assert.equal('role' in profile,false);
  const meta = await (await post('meta',undefined,'GET')).json();
  assert.equal(meta.cloudMode,true);
  assert.equal(meta.promotionsEnabled,true);
  for (const invalid of [
    { discountValue: 100 },
    { plans: ['nano'] },
    { perUserLimit: 0 },
    { code: ' ' },
    { expiresAt: 'invalid' },
  ]) {
    assert.equal((await post('admin/coupons', { ...coupon, ...invalid })).status, 400);
  }
  assert.equal((await post('admin/users/' + user.id + '/limits', { role: 'admin' }, 'PATCH')).status, 400);
  assert.equal(writes.length, 0);
  assert.equal((await post('admin/coupons', { ...coupon, created_by: 'someone' })).status, 200);
  assert.equal(writes[0].p_actor, user.id);
  assert.equal(writes[0].p_data.code, 'SALE');
  assert.equal(writes[0].p_data.created_by, undefined);
  assert.equal(
    (await post('admin/offers', { userId: user.id, planId: 'pro', offerType: 'complimentary_upgrade' })).status,
    200,
  );
  assert.equal((await post('admin/users/' + user.id + '/limits', { projects: 10 }, 'PATCH')).status, 200);
  user.role = 'user';
  assert.equal((await post('payment/offers/' + user.id + '/claim', { userId: 'other' })).status, 200);
  assert.equal(writes.at(-1).p_actor, user.id);
  assert.equal(writes.at(-1).p_action, 'claim');
  assert.equal(orders.mock.callCount(), 0);
});
