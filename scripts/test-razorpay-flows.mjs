// End-to-end Razorpay test-mode integration test backed by real PostgreSQL + PostgREST + Express.
// Never uses live payment credentials or external webhook endpoints.
import './acceptance/local-environment.mjs';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { Pool } = createRequire(import.meta.url)('pg');

const HOST = '127.0.0.1';
const PG_BIN = process.env.PG_BIN || '';
const POSTGREST_BIN =
  process.env.POSTGREST_BIN ||
  (process.platform === 'win32'
    ? join(process.env.LOCALAPPDATA || '', 'WebPulseLocal', 'rest', 'postgrest.exe')
    : 'postgrest');

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, HOST, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function base64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function signHs256(payload, secret) {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify(payload));
  const sig = base64url(createHmac('sha256', secret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

async function waitForHttp(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const runPg = (exe, ...args) =>
  execFileSync(join(PG_BIN, exe), args, { encoding: 'utf8', windowsHide: true, stdio: 'ignore' });

test('Real PostgreSQL + PostgREST Razorpay test-mode payment lifecycle', async (t) => {
  assert.ok(existsSync(POSTGREST_BIN) || !process.platform.startsWith('win'), `Missing PostgREST at ${POSTGREST_BIN}`);

  const tempDir = mkdtempSync(join(tmpdir(), 'webpulse-rzp-pg-'));
  const pgData = join(tempDir, 'data');
  const pgLog = join(tempDir, 'pg.log');
  const pgPwFile = join(tempDir, 'pw');
  const pgPassword = randomBytes(24).toString('hex');
  const pgPort = await freePort();
  const restPort = await freePort();
  const proxyPort = await freePort();
  const pgrstSecret = randomBytes(32).toString('hex');
  const appJwtSecret = randomBytes(32).toString('hex');
  const rzpKeySecret = 'rzp_test_secret_local_only_' + randomBytes(8).toString('hex');
  const rzpWebhookSecret = 'whsec_test_local_only_' + randomBytes(8).toString('hex');
  const serviceRoleJwt = signHs256({ role: 'service_role', iat: Math.floor(Date.now() / 1000) }, pgrstSecret);

  let pgStarted = false;
  let restProc = null;
  let restProxy = null;
  let server = null;
  let rootPool = null;
  let dbPool = null;

  t.after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (restProxy) await new Promise((r) => restProxy.close(r));
    if (restProc && !restProc.killed) {
      restProc.kill('SIGTERM');
      await new Promise((r) => restProc.once('exit', r));
    }
    if (dbPool) await dbPool.end();
    if (rootPool) await rootPool.end();
    if (pgStarted) {
      try {
        runPg('pg_ctl', '-D', pgData, '-m', 'fast', '-w', 'stop');
      } catch {
        // best effort
      }
    }
    rmSync(tempDir, { recursive: true, force: true });
  });

  writeFileSync(pgPwFile, pgPassword, { mode: 0o600 });
  runPg('initdb', '-D', pgData, '-U', 'postgres', '-A', 'scram-sha-256', `--pwfile=${pgPwFile}`, '-E', 'UTF8', '--locale=C');
  const pgOpts = `-h ${HOST} -p ${pgPort}${process.platform === 'win32' ? '' : ' -c unix_socket_directories='}`;
  runPg('pg_ctl', '-D', pgData, '-l', pgLog, '-o', pgOpts, '-w', 'start');
  pgStarted = true;

  rootPool = new Pool({ host: HOST, port: pgPort, user: 'postgres', password: pgPassword, database: 'postgres', ssl: false, max: 10 });
  await rootPool.query('CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;');
  await rootPool.query('CREATE DATABASE cloud');

  dbPool = new Pool({ host: HOST, port: pgPort, user: 'postgres', password: pgPassword, database: 'cloud', ssl: false, max: 20 });
  await dbPool.query(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT null::uuid';
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS 'SELECT null::jsonb';
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
  `);

  const readSql = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  await dbPool.query(readSql('../supabase/development_full_schema.sql'));
  await dbPool.query(readSql('./acceptance/permissions.sql'));
  await dbPool.query(`
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
  `);

  const restConf = join(tempDir, 'postgrest.conf');
  writeFileSync(
    restConf,
    [
      `db-uri = "postgres://postgres:${pgPassword}@${HOST}:${pgPort}/cloud"`,
      'db-schemas = "public"',
      'db-anon-role = "anon"',
      'db-pool = 20',
      `server-host = "${HOST}"`,
      `server-port = ${restPort}`,
      `jwt-secret = "${pgrstSecret}"`,
    ].join('\n'),
    { mode: 0o600 }
  );
  restProc = spawn(POSTGREST_BIN, [restConf], { stdio: 'ignore', windowsHide: true });
  await waitForHttp(`http://${HOST}:${restPort}/`);

  const realFetch = globalThis.fetch;
  restProxy = createHttpServer((req, res) => {
    const rawUrl = req.url || '/';
    const stripped = rawUrl.startsWith('/rest/v1/') ? rawUrl.slice('/rest/v1'.length) : rawUrl === '/rest/v1' ? '/' : rawUrl;
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      try {
        const upstream = await realFetch(`http://${HOST}:${restPort}${stripped}`, {
          method: req.method,
          headers: { ...req.headers, host: `${HOST}:${restPort}` },
          body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
        });
        res.statusCode = upstream.status;
        upstream.headers.forEach((v, k) => {
          if (k.toLowerCase() !== 'transfer-encoding' && k.toLowerCase() !== 'content-encoding') res.setHeader(k, v);
        });
        res.end(Buffer.from(await upstream.arrayBuffer()));
      } catch {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ message: 'PostgREST unreachable' }));
      }
    });
  });
  await new Promise((r) => restProxy.listen(proxyPort, HOST, r));

  Object.assign(process.env, {
    NODE_ENV: 'test',
    CLOUD_MODE: 'true',
    BILLING_HOLD: 'false',
    BILLING_ENABLED: 'true',
    WP_PROMOTIONS_ENABLED: 'false',
    SUPABASE_URL: `http://${HOST}:${proxyPort}`,
    SUPABASE_SERVICE_KEY: serviceRoleJwt,
    JWT_SECRET: appJwtSecret,
    RAZORPAY_KEY_ID: 'rzp_test_local_only',
    RAZORPAY_KEY_SECRET: rzpKeySecret,
    RAZORPAY_WEBHOOK_SECRET: rzpWebhookSecret,
    RESEND_API_KEY: 're_test_local_only',
    RESEND_FROM_EMAIL: 'noreply@example.test',
    FRONTEND_URL: 'http://localhost:5173',
    BACKEND_URL: 'http://localhost:3000',
  });

  // Intercept only external Resend API calls.
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = typeof url === 'string' ? new URL(url) : url instanceof URL ? url : new URL(url.url);
    if (parsed.hostname === 'api.resend.com') {
      return new Response(JSON.stringify({ id: 'email_rzp_fixture' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return realFetch(url, options);
  });

  // Controlled Razorpay test-mode gateway fixture
  const ordersStore = new Map();
  const paymentsStore = new Map();
  let failNextOrder = false;
  let orderCounter = 1;
  let payCounter = 1;

  const { default: razorpay } = await import('../packages/server/src/config/razorpay.js');
  t.mock.method(razorpay.orders, 'create', async (opts) => {
    if (failNextOrder) {
      failNextOrder = false;
      throw new Error('Gateway timeout');
    }
    const id = `order_Test${String(orderCounter++).padStart(4, '0')}`;
    const order = {
      id,
      amount: opts.amount,
      currency: opts.currency,
      receipt: opts.receipt,
      notes: opts.notes,
      status: 'created',
    };
    ordersStore.set(id, order);
    return order;
  });
  t.mock.method(razorpay.orders, 'fetch', async (id) => {
    const order = ordersStore.get(id);
    if (!order) throw new Error('Order not found');
    return order;
  });
  t.mock.method(razorpay.payments, 'fetch', async (id) => {
    const payment = paymentsStore.get(id);
    if (!payment) throw new Error('Payment not found');
    return payment;
  });

  const { default: createApp } = await import('../packages/server/src/app.js');
  const { default: jwt } = await import('jsonwebtoken');
  server = createApp().listen(0, HOST);
  await new Promise((r) => server.once('listening', r));
  const baseUrl = `http://${HOST}:${server.address().port}`;

  const createUser = async (email, plan = 'nano') => {
    const { rows } = await dbPool.query(
      `INSERT INTO users(email, name, plan, is_verified) VALUES ($1, 'RZP Tester', $2, true) RETURNING id, email, plan`,
      [email, plan]
    );
    const user = rows[0];
    const jti = randomBytes(16).toString('hex');
    await dbPool.query(
      `INSERT INTO user_sessions(user_id, token_id, user_agent, ip, expires_at) VALUES ($1, $2, 'node-test', '127.0.0.1', now() + interval '1 day')`,
      [user.id, jti]
    );
    const token = jwt.sign(
      { userId: user.id, id: user.id, email: user.email, plan: user.plan, jti, purpose: 'session' },
      appJwtSecret,
      { expiresIn: '1h' }
    );
    return { user, token };
  };

  const api = (path, { method = 'GET', token, body, rawBody, headers = {} } = {}) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
    });

  const signPayment = (orderId, paymentId) =>
    createHmac('sha256', rzpKeySecret).update(`${orderId}|${paymentId}`).digest('hex');

  const buyer = await createUser('buyer@example.test', 'nano');
  const other = await createUser('other@example.test', 'nano');

  // 1. Failed checkout (gateway failure releases hold)
  failNextOrder = true;
  const failRes = await api('/api/v1/payment/order', { method: 'POST', token: buyer.token, body: { planId: 'pro' } });
  const failBody = await failRes.json();
  assert.equal(failRes.status, 502, JSON.stringify(failBody));
  assert.equal(failBody.code, 'PAYMENT_GATEWAY_ERROR');
  const failedIntents = await dbPool.query(`SELECT status FROM payment_orders WHERE user_id = $1`, [buyer.user.id]);
  assert.equal(failedIntents.rows[0].status, 'failed');

  // 2. Cancelled checkout
  const cancelOrderRes = await api('/api/v1/payment/order', { method: 'POST', token: buyer.token, body: { planId: 'lite' } });
  assert.equal(cancelOrderRes.status, 200);
  const { order: cancelOrder } = await cancelOrderRes.json();
  await dbPool.query(`UPDATE payment_orders SET status = 'cancelled' WHERE provider_order_id = $1`, [cancelOrder.id]);
  const cancelPayId = `pay_Cancel${String(payCounter++).padStart(4, '0')}`;
  ordersStore.set(cancelOrder.id, { ...ordersStore.get(cancelOrder.id), status: 'paid' });
  paymentsStore.set(cancelPayId, {
    id: cancelPayId,
    order_id: cancelOrder.id,
    amount: cancelOrder.amount,
    currency: 'INR',
    status: 'captured',
    captured: true,
    amount_refunded: 0,
    method: 'card',
    created_at: Math.floor(Date.now() / 1000),
  });
  const cancelVerify = await api('/api/v1/payment/verify', {
    method: 'POST',
    token: buyer.token,
    body: {
      razorpay_order_id: cancelOrder.id,
      razorpay_payment_id: cancelPayId,
      razorpay_signature: signPayment(cancelOrder.id, cancelPayId),
    },
  });
  assert.ok(cancelVerify.status >= 400, `Expected cancelled order verify to fail, got ${cancelVerify.status}`);
  assert.equal((await dbPool.query('SELECT plan FROM users WHERE id = $1', [buyer.user.id])).rows[0].plan, 'nano');

  // 3. Successful checkout
  const orderRes = await api('/api/v1/payment/order', { method: 'POST', token: buyer.token, body: { planId: 'pro' } });
  assert.equal(orderRes.status, 200);
  const { order } = await orderRes.json();
  const payId = `pay_Ok${String(payCounter++).padStart(4, '0')}`;
  ordersStore.set(order.id, { ...ordersStore.get(order.id), status: 'paid' });
  paymentsStore.set(payId, {
    id: payId,
    order_id: order.id,
    amount: order.amount,
    currency: 'INR',
    status: 'captured',
    captured: true,
    amount_refunded: 0,
    method: 'upi',
    created_at: Math.floor(Date.now() / 1000),
  });

  // 5a. Invalid payment verification (bad signature + missing fields + wrong owner)
  const badSig = await api('/api/v1/payment/verify', {
    method: 'POST',
    token: buyer.token,
    body: { razorpay_order_id: order.id, razorpay_payment_id: payId, razorpay_signature: '0'.repeat(64) },
  });
  assert.equal(badSig.status, 400);
  const missingFields = await api('/api/v1/payment/verify', {
    method: 'POST',
    token: buyer.token,
    body: { razorpay_order_id: order.id },
  });
  assert.equal(missingFields.status, 400);
  const wrongOwner = await api('/api/v1/payment/verify', {
    method: 'POST',
    token: other.token,
    body: { razorpay_order_id: order.id, razorpay_payment_id: payId, razorpay_signature: signPayment(order.id, payId) },
  });
  assert.equal(wrongOwner.status, 403);

  // Valid verify
  const okVerify = await api('/api/v1/payment/verify', {
    method: 'POST',
    token: buyer.token,
    body: { razorpay_order_id: order.id, razorpay_payment_id: payId, razorpay_signature: signPayment(order.id, payId) },
  });
  const okVerifyBody = await okVerify.json();
  assert.equal(okVerify.status, 200, JSON.stringify(okVerifyBody));
  assert.equal(okVerifyBody.plan, 'pro');
  assert.equal((await dbPool.query('SELECT plan FROM users WHERE id = $1', [buyer.user.id])).rows[0].plan, 'pro');

  // 4. Repeated payment callback (idempotent)
  const repeatVerify = await api('/api/v1/payment/verify', {
    method: 'POST',
    token: buyer.token,
    body: { razorpay_order_id: order.id, razorpay_payment_id: payId, razorpay_signature: signPayment(order.id, payId) },
  });
  const repeatBody = await repeatVerify.json();
  assert.equal(repeatVerify.status, 200);
  assert.equal(repeatBody.message, 'Payment already processed');
  assert.equal(
    (await dbPool.query('SELECT count(*)::int AS n FROM payments WHERE provider_payment_id = $1', [payId])).rows[0].n,
    1
  );

  // 6. Signed webhook replay using local fixtures
  const webhookPayload = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: payId,
          order_id: order.id,
          amount: order.amount,
          currency: 'INR',
          status: 'captured',
        },
      },
    },
  });
  const goodHookSig = createHmac('sha256', rzpWebhookSecret).update(webhookPayload).digest('hex');
  const badHookRes = await api('/api/v1/payment/webhook', {
    method: 'POST',
    rawBody: webhookPayload,
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'a'.repeat(64) },
  });
  assert.equal(badHookRes.status, 401);
  const hookRes = await api('/api/v1/payment/webhook', {
    method: 'POST',
    rawBody: webhookPayload,
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': goodHookSig },
  });
  const hookBody = await hookRes.json();
  assert.equal(hookRes.status, 200, JSON.stringify(hookBody));
  assert.equal(hookBody.applied, false);
  assert.equal(
    (await dbPool.query('SELECT count(*)::int AS n FROM payments WHERE provider_payment_id = $1', [payId])).rows[0].n,
    1
  );

  // A refund notification is not evidence of a new capture. The capture-only
  // endpoint must authenticate it without changing the purchase or its plan.
  const refundPayload = JSON.stringify({
    event: 'refund.processed',
    payload: { refund: { entity: { payment_id: payId, amount: order.amount, status: 'processed' } } },
  });
  const refundSignature = createHmac('sha256', rzpWebhookSecret).update(refundPayload).digest('hex');
  for (const [signature, expected] of [[goodHookSig, 401], [refundSignature, 204], [refundSignature, 204]]) {
    const response = await api('/api/v1/payment/webhook', {
      method: 'POST',
      rawBody: refundPayload,
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signature },
    });
    assert.equal(response.status, expected);
  }
  assert.deepEqual(
    (await dbPool.query('SELECT status FROM payments WHERE provider_payment_id = $1', [payId])).rows,
    [{ status: 'paid' }],
  );
  assert.equal((await dbPool.query('SELECT plan FROM users WHERE id = $1', [buyer.user.id])).rows[0].plan, 'pro');

  // 7. Receipt download (owner gets PDF, other user gets 403)
  const receiptRes = await api(`/api/v1/payment/receipt/${payId}`, { token: buyer.token });
  assert.equal(receiptRes.status, 200);
  assert.match(receiptRes.headers.get('content-type') || '', /application\/pdf/);
  const pdfBytes = Buffer.from(await receiptRes.arrayBuffer());
  assert.equal(pdfBytes.subarray(0, 5).toString('utf8'), '%PDF-');
  const foreignReceipt = await api(`/api/v1/payment/receipt/${payId}`, { token: other.token });
  assert.equal(foreignReceipt.status, 403);

  // 8. Payment history
  const histRes = await api('/api/v1/payment/history', { token: buyer.token });
  assert.equal(histRes.status, 200);
  const hist = await histRes.json();
  assert.ok(Array.isArray(hist) && hist.some((p) => p.id === payId && p.plan === 'pro' && p.status === 'paid'));

  // 10a. Entitlement refresh after upgrade
  const sessPro = await (await api('/api/v1/auth/session', { token: buyer.token })).json();
  assert.equal(sessPro.user.plan, 'pro');

  // 9. Downgrade following upgrade
  const dgRes = await api('/api/v1/payment/downgrade', { method: 'POST', token: buyer.token, body: { planId: 'nano' } });
  assert.equal(dgRes.status, 200);
  assert.equal((await dgRes.json()).plan, 'nano');
  assert.equal((await dbPool.query('SELECT plan FROM users WHERE id = $1', [buyer.user.id])).rows[0].plan, 'nano');

  // 10b. Entitlement refresh after downgrade
  const sessNano = await (await api('/api/v1/auth/session', { token: buyer.token })).json();
  assert.equal(sessNano.user.plan, 'nano');
});
