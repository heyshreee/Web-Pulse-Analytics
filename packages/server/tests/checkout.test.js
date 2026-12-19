import assert from 'node:assert/strict';
import test from 'node:test';

Object.assign(process.env, {
  NODE_ENV: 'test',
  CLOUD_MODE: 'true',
  BILLING_ENABLED: 'true',
  BILLING_HOLD: 'false',
  PROMOTIONS_ENABLED: 'true',
  RAZORPAY_WEBHOOK_SECRET: 'dummy-webhook',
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

import { createHmac } from 'node:crypto';

test('authenticated checkout and signed provider callback use the same discounted intent', async (t) => {
  const id = '00000000-0000-4000-8000-000000000001';
  const user = { id: 'owner', plan: 'nano' };
  let forceReview = false;
  let intent,
    order,
    settled = false,
    quotes = 0,
    creates = 0,
    settlements = 0;
  t.mock.method(db, 'from', (table) => ({
    select() {
      return this;
    },
    eq() {
      return this;
    },
    is() {
      return this;
    },
    limit() {
      return this;
    },
    update(patch) {
      if (table === 'payment_orders') Object.assign(intent, patch);
      return this;
    },
    single() {
      return { data: table === 'users' ? user : intent };
    },
    maybeSingle() {
      return { data: table === 'payment_orders' ? intent : { user_id: user.id, revoked_at: null } };
    },
  }));
  t.mock.method(db, 'rpc', (name, args) => {
    if (name === 'quote_checkout') {
      quotes++;
      assert.equal(args.p_code, 'SAVE');
      assert.equal(args.p_user, user.id);
      if (args.p_create)
        intent = {
          id,
          user_id: user.id,
          plan_id: 'pro',
          gross_amount: 699,
          discount_amount: 87.38,
          final_amount: 611.62,
          currency: 'INR',
          status: 'created',
          coupon_id: 'coupon',
          offer_id: null,
        };
      return {
        data: {
          intentId: args.p_create ? id : null,
          planId: 'pro',
          grossAmount: 699,
          discountAmount: 87.38,
          finalAmount: 611.62,
          currency: 'INR',
        },
      };
    }
    assert.equal(name, 'reconcile_capture');
    assert.equal(args.p_receipt, id);
    assert.equal(args.p_promotions, true);
    assert.equal(args.p_user, user.id);
    assert.equal(args.p_paise, 61162);
    if (forceReview) return { data: 'review' };
    settlements++;
    const data = !settled;
    settled = true;
    intent.status = 'paid';
    return { data: data ? 'applied' : 'duplicate' };
  });
  t.mock.method(gateway.orders, 'create', (options) => {
    creates++;
    assert.equal(intent.id, options.receipt);
    assert.equal(options.amount, 61162);
    order = { ...options, id: 'order_test', status: 'created' };
    return order;
  });
  const payment = {
    id: 'pay_test',
    order_id: 'order_test',
    status: 'captured',
    captured: true,
    amount: 61162,
    currency: 'INR',
    amount_refunded: 0,
  };
  t.mock.method(gateway.orders, 'fetch', () => ({ ...order, status: 'paid' }));
  t.mock.method(gateway.payments, 'fetch', () => payment);
  const server = app().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/v1/payment/';
  const send = (path, body, headers) =>
    fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
  const auth = { Authorization: 'Bearer ' + generateToken(user.id) };
  const post = (path, data) => send(path, JSON.stringify(data), auth);
  const input = { planId: 'pro', couponCode: ' save ' };
  assert.equal((await send('order', JSON.stringify(input), {})).status, 403);
  for (const bad of [{ amount: 1 }, { offerId: id }, { planId: 'nano' }, { couponCode: [] }, { couponId: id }]) {
    assert.equal((await post('order', { ...input, ...bad })).status, 400);
  }
  assert.equal(quotes, 0);
  const preview = await post('promo/validate', input);
  assert.equal((await preview.json()).quote.finalAmount, 611.62);
  assert.equal(creates, 0);
  assert.equal(intent, undefined);
  const result = await post('order', input);
  assert.equal((await result.json()).order.amount, 61162);
  assert.equal(intent.provider_order_id, 'order_test');
  assert.equal(creates, 1);
  const sign = (key, raw) => createHmac('sha256', key).update(raw).digest('hex');
  const raw = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: payment } } }, null, 2);
  const hook = (body, signature = sign('dummy-webhook', body)) =>
    send('webhook', body, { 'x-razorpay-signature': signature });
  assert.equal((await hook(raw + ' ', sign('dummy-webhook', raw))).status, 401);
  assert.equal((await hook(raw.replace('61162', '1'))).status, 400);
  const callback = {
    razorpay_order_id: order.id,
    razorpay_payment_id: payment.id,
    razorpay_signature: sign('dummy', 'order_test|pay_test'),
  };
  assert.equal((await post('verify', { ...callback, razorpay_signature: '0'.repeat(64) })).status, 400);
  intent.user_id = 'another';
  assert.equal((await post('verify', callback)).status, 403);
  intent.user_id = user.id;
  payment.amount = 69900;
  assert.equal((await post('verify', callback)).status, 400);
  payment.amount = 61162;
  assert.equal(settlements, 0);
  forceReview = true;
  const queued = await hook(raw);
  assert.equal(queued.status, 202);
  assert.equal((await queued.json()).state, 'review');
  const underReview = await post('verify', callback);
  assert.equal(underReview.status, 409);
  assert.equal((await underReview.json()).code, 'PAYMENT_REVIEW');
  forceReview = false;
  assert.equal((await (await hook(raw)).json()).applied, true);
  assert.equal((await (await hook(raw)).json()).applied, false);
  assert.equal((await (await post('verify', callback)).json()).message, 'Payment already processed');
  assert.equal(settlements, 3);
});

test('operator replay refetches captured evidence and skips terminal records', async () => {
  const { retryCapture } = await import('../src/services/paymentVerification.js');
  let state = 'retry';
  let calls = 0;
  const local = {
    from(table) {
      assert.equal(table, 'capture_reconciliation');
      return {
        select() {
          return this;
        },
        eq(key, value) {
          assert.equal(key, 'provider_payment_id');
          assert.equal(value, 'pay_test');
          return this;
        },
        maybeSingle() {
          return { data: { state, amount_paise: 19900, provider_order_id: 'order_test' } };
        },
      };
    },
    rpc(name, args) {
      assert.equal(name, 'reconcile_capture');
      assert.equal(args.p_paise, 19900);
      assert.equal(args.p_order, 'order_test');
      assert.equal(args.p_receipt, 'local');
      return { data: 'applied' };
    },
  };
  const provider = {
    orders: {
      fetch(id) {
        calls++;
        return {
          id,
          amount: 19900,
          currency: 'INR',
          status: 'paid',
          receipt: 'local',
          notes: { userId: 'owner', planId: 'lite' },
        };
      },
    },
    payments: {
      fetch(id) {
        return {
          id,
          order_id: 'order_test',
          amount: 19900,
          currency: 'INR',
          status: 'captured',
          captured: true,
          amount_refunded: 0,
        };
      },
    },
  };
  assert.equal((await retryCapture(provider, local, 'pay_test')).applied, true);
  for (state of ['refunded', 'settled'])
    assert.equal((await retryCapture(provider, local, 'pay_test')).applied, false);
  assert.equal(calls, 1);
});

test('an unsuccessful order releases only its own unbound hold', async () => {
  const { checkout } = await import('../src/services/checkout.js');
  const intentId = '00000000-0000-4000-8000-000000000003';
  const updates = [];
  const local = {
    rpc() {
      return {
        data: {
          intentId,
          grossAmount: 199,
          discountAmount: 20,
          finalAmount: 179,
          planId: 'lite',
          currency: 'INR',
        },
      };
    },
    from(table) {
      assert.equal(table, 'payment_orders');
      return {
        update(patch) {
          updates.push({ patch, where: {} });
          return this;
        },
        eq(key, val) {
          updates.at(-1).where[key] = val;
          return this;
        },
        is(key, val) {
          return this.eq(key, val);
        },
        select() {
          return this;
        },
        single() {
          return { error: Error('bind failed') };
        },
      };
    },
  };
  for (const response of [
    null,
    { id: 'order_x', amount: 17900, currency: 'INR', receipt: intentId, status: 'created' },
  ]) {
    const fake = { orders: { create: () => response } };
    await assert.rejects(checkout(local, fake, 'owner', { planId: 'lite', couponCode: 'SAVE' }, true), {
      code: response ? 'CHECKOUT_UNAVAILABLE' : 'PAYMENT_GATEWAY_ERROR',
    });
    assert.deepEqual(updates.at(-1), {
      patch: { status: 'failed' },
      where: { id: intentId, user_id: 'owner', status: 'created', provider_order_id: null },
    });
  }
});
