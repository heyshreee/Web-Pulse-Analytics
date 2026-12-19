// Separate process on loopback only. The two stack API instances stay held.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
const env = process.env;
assert.equal(env.NODE_ENV, 'test');
assert.equal(env.SUPABASE_URL, 'http://gateway');
assert.equal(env.CLOUD_MODE, 'true');
assert.equal(env.BILLING_HOLD, 'true');
assert.equal(env.WP_ENVIRONMENT, 'development');
delete env.WP_REDIS_REST_TOKEN;
delete env.WP_REDIS_REST_URL;
delete env.WP_SOCKET_REDIS_URL;
Object.assign(env, {
  BILLING_ENABLED: 'true', BILLING_HOLD: 'false', PROMOTIONS_ENABLED: 'true',
  RAZORPAY_KEY_ID: 'rzp_test_fixture', RAZORPAY_KEY_SECRET: 'dummy-local',
  RAZORPAY_WEBHOOK_SECRET: 'dummy-webhook',
});
const { default: createApp } = await import('./packages/server/src/app.js');
const { default: gateway } = await import('./packages/server/src/config/razorpay.js');
const { default: mail } = await import('./packages/server/src/services/email.service.js');
mail.sendNewLoginEmail = mail.sendPaymentSuccessEmail = async () => true;
let order;
gateway.orders.create = async input => {
  order = { ...input, status: 'created', id: 'order_fixture' };
  return order;
};
gateway.orders.fetch = async id => {
  assert.equal(id, order.id);
  return { ...order, status: 'paid' };
};
const payment = { id: 'pay_fixture', order_id: 'order_fixture', currency: 'INR',
  amount: 19900, status: 'captured', captured: true, amount_refunded: 0, created_at: 1760000000 };
gateway.payments.fetch = async id => {
  assert.equal(id, payment.id);
  return payment;
};
const server = createApp().listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port + '/api/v1/';
async function request(path, token, body, status = 200, headers = {}) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest',
      ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, status, path + ' status ' + response.status);
  if (response.headers.get('content-type')?.includes('application/pdf')) {
    assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0,5).toString(), '%PDF-');
    return;
  }
  return response.json();
}
try {
  const login = (email, password) => request('auth/login', null, { email, password });
  const buyer = (await login('member@example.test', 'New-Dummy-Pass-335')).token;
  const other = (await login('owner@example.test', 'Local-Dummy-Pass-188')).token;
  const result = await request('payment/order', buyer, { planId: 'lite' });
  assert.equal(result.order.amount, payment.amount);
  assert.deepEqual(Object.keys(result.order).sort(), ['amount','currency','id','status']);
  const sign = (key, message) => createHmac('sha256', key).update(message).digest('hex');
  const body = { event: 'payment.captured', payload: { payment: { entity: payment } } };
  const webhook = { 'x-razorpay-signature': sign(env.RAZORPAY_WEBHOOK_SECRET, JSON.stringify(body)) };
  await request('payment/webhook', null, body, 401);
  const verify = { razorpay_order_id: order.id, razorpay_payment_id: payment.id,
    razorpay_signature: sign(env.RAZORPAY_KEY_SECRET, order.id + '|' + payment.id) };
  await request('payment/verify', other, verify, 403);
  await Promise.all([request('payment/webhook', null, body, 200, webhook),
    request('payment/verify', buyer, verify)]);
  assert.equal((await request('payment/webhook', null, body, 200, webhook)).applied, false);
  const history = await request('payment/history', buyer);
  assert.equal(history.length, 1);
  assert.equal(history[0].plan, 'lite');
  assert.equal(history[0].status, 'paid');
  assert.equal(history[0].amount, 199);
  assert.equal((await request('payment/history', other)).length, 0);
  await request('payment/receipt/' + payment.id, other, undefined, 403);
  await request('payment/receipt/' + payment.id, buyer);
  console.log('Passed isolated checkout, signed capture, concurrent verification, replay, ledger and receipt ownership');
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
