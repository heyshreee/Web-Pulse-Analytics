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
  const user = { id: 'owner', name: 'Owner', email: 'owner@example.test', plan: 'pro' };
  const activityInserts = [];
  const emailCalls = [];
  const { default: emailService } = await import('../src/services/email.service.js');
  t.mock.method(emailService, 'sendPlanDowngradedEmail', async () => {
    emailCalls.push(1);
    return { id: 'msg-test' };
  });
  let failUserUpdate = false;
  const orders = t.mock.method(gateway.orders, 'create', () => {
    throw new Error('Unexpected order');
  });
  t.mock.method(db, 'from', (table) => {
    const query = {
      patch: null,
      neqFilter: null,
      select() {
        return query;
      },
      limit() {
        return query;
      },
      eq(key, value) {
        if (table === 'users') {
          assert.equal(key, 'id');
          assert.equal(value, user.id);
        }
        return query;
      },
      neq(key, value) {
        query.neqFilter = [key, value];
        return query;
      },
      update(patch) {
        query.patch = patch;
        return query;
      },
      insert(row) {
        if (table === 'activity_logs') activityInserts.push(row);
        return query;
      },
      single() {
        return { data: table === 'users' ? user : {} };
      },
      maybeSingle() {
        if (table === 'users' && query.patch) {
          if (failUserUpdate) return { data: null, error: new Error('db down') };
          if (query.neqFilter && user[query.neqFilter[0]] === query.neqFilter[1]) {
            return { data: null, error: null };
          }
          Object.assign(user, query.patch);
          return { data: { id: user.id }, error: null };
        }
        return { data: { user_id: user.id, revoked_at: null } };
      },
    };
    return query;
  });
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
  const activityBeforeConcurrent = activityInserts.length;
  const emailBeforeConcurrent = emailCalls.length;
  user.plan = 'pro';
  const [c1, c2] = await Promise.all([
    post('downgrade', { planId: 'nano' }),
    post('downgrade', { planId: 'nano' }),
  ]);
  assert.equal(c1.status, 200);
  assert.equal(c2.status, 200);
  assert.equal(user.plan, 'nano');
  assert.equal(activityInserts.length - activityBeforeConcurrent, 1, 'concurrent downgrade must log activity once');
  assert.equal(emailCalls.length - emailBeforeConcurrent, 1, 'concurrent downgrade must send email once');

  failUserUpdate = true;
  user.plan = 'pro';
  const failed = await post('downgrade', { planId: 'nano' });
  assert.equal(failed.status, 500);
  assert.equal(user.plan, 'pro');
  assert.equal(activityInserts.length - activityBeforeConcurrent, 1);
  assert.equal(emailCalls.length - emailBeforeConcurrent, 1);
  failUserUpdate = false;

  user.plan = 'nano';
  const alreadyNano = await post('downgrade', { planId: 'nano' });
  assert.equal(alreadyNano.status, 200);
  const alreadyBody = await alreadyNano.json();
  assert.equal(alreadyBody.plan, 'nano');
  assert.match(alreadyBody.message, /already on nano/i);
  assert.equal((await post('downgrade', { planId: 'max' })).status, 400);
  assert.equal((await post('promo/validate', { planId: 'pro' })).status, 503);
  for (const field of ['couponCode', 'offer_id']) {
    const res = await post('order', { planId: 'lite', [field]: 'dummy' });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).code, 'BILLING_DISABLED');
  }
  assert.equal(orders.mock.callCount(), 0);
});
