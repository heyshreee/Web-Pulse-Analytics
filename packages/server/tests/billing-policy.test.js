import assert from 'node:assert/strict';
import test from 'node:test';

Object.assign(process.env, {
  NODE_ENV: 'test',
  CLOUD_MODE: 'true',
  BILLING_ENABLED: 'true',
  BILLING_HOLD: 'false',
  PROMOTIONS_ENABLED: 'false',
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

test('Isolated test billing accepts nano/free, rejects invalid downgrades and blocks disabled promotions', async (t) => {
  const user = { id: 'owner', name: 'Owner', plan: 'pro' };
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
  const post = (path, body) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/v1/payment/' + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  for (const planId of ['nano', 'free']) {
    user.plan = 'pro';
    const res = await post('downgrade', { planId });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).plan, 'nano');
    assert.equal(user.plan, 'nano');
  }
  assert.equal((await post('downgrade', { planId: 'max' })).status, 400);
  assert.equal((await post('promo/validate', { planId: 'pro' })).status, 503);
  for (const field of ['couponCode', 'offer_id']) {
    const res = await post('order', { planId: 'lite', [field]: 'dummy' });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).code, 'BILLING_DISABLED');
  }
  assert.equal(orders.mock.callCount(), 0);
});
