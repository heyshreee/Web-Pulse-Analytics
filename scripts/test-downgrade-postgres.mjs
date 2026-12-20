// Real PostgreSQL + PostgREST + Express integration test for atomic plan downgrade.
// Requires:
//   - pg (via NODE_PATH or installed locally)
//   - PG_BIN pointing to PostgreSQL binaries (initdb, pg_ctl)
//   - POSTGREST_BIN pointing to postgrest binary (defaults to %LOCALAPPDATA%\WebPulseLocal\rest\postgrest.exe on Windows, or `postgrest`)
// Uses only isolated disposable local databases and test credentials.
import './acceptance/local-environment.mjs';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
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
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signHs256(payload, secret) {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify(payload));
  const sig = base64url(
    createHmac('sha256', secret).update(`${header}.${body}`).digest()
  );
  return `${header}.${body}.${sig}`;
}

async function waitForHttp(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry until deadline
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const runPg = (exe, ...args) =>
  execFileSync(join(PG_BIN, exe), args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio: 'ignore',
  });

test('Real PostgreSQL + PostgREST atomic plan downgrade integration', async (t) => {
  assert.ok(existsSync(POSTGREST_BIN) || !process.platform.startsWith('win'), `Missing PostgREST binary at ${POSTGREST_BIN}`);

  const tempDir = mkdtempSync(join(tmpdir(), 'webpulse-downgrade-pg-'));
  const pgData = join(tempDir, 'data');
  const pgLog = join(tempDir, 'pg.log');
  const pgPwFile = join(tempDir, 'pw');
  const pgPassword = randomBytes(24).toString('hex');
  const pgPort = await freePort();
  const restPort = await freePort();
  const postgrestJwtSecret = randomBytes(32).toString('hex');
  const appJwtSecret = randomBytes(32).toString('hex');
  const serviceRoleJwt = signHs256(
    { role: 'service_role', iat: Math.floor(Date.now() / 1000) },
    postgrestJwtSecret
  );

  let pgStarted = false;
  let restProc = null;
  let restProxy = null;
  let cloudServer = null;
  let rootPool = null;
  let cloudPool = null;

  t.after(async () => {
    if (cloudServer) {
      await new Promise((resolve) => cloudServer.close(resolve));
    }
    if (restProxy) {
      await new Promise((resolve) => restProxy.close(resolve));
    }
    if (restProc && !restProc.killed) {
      restProc.kill('SIGTERM');
      await new Promise((resolve) => restProc.once('exit', resolve));
    }
    if (cloudPool) await cloudPool.end();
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

  // 1. Initialize and start disposable PostgreSQL
  writeFileSync(pgPwFile, pgPassword, { mode: 0o600 });
  runPg('initdb', '-D', pgData, '-U', 'postgres', '-A', 'scram-sha-256', `--pwfile=${pgPwFile}`, '-E', 'UTF8', '--locale=C');
  const pgOpts = `-h ${HOST} -p ${pgPort}${process.platform === 'win32' ? '' : ' -c unix_socket_directories='}`;
  runPg('pg_ctl', '-D', pgData, '-l', pgLog, '-o', pgOpts, '-w', 'start');
  pgStarted = true;

  rootPool = new Pool({ host: HOST, port: pgPort, user: 'postgres', password: pgPassword, database: 'postgres', ssl: false, max: 10 });
  await rootPool.query('CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;');
  await rootPool.query('CREATE DATABASE cloud');

  cloudPool = new Pool({ host: HOST, port: pgPort, user: 'postgres', password: pgPassword, database: 'cloud', ssl: false, max: 20 });
  await cloudPool.query(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT null::uuid';
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS 'SELECT null::jsonb';
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
  `);

  const readSql = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  await cloudPool.query(readSql('../supabase/development_full_schema.sql'));
  await cloudPool.query(readSql('./acceptance/permissions.sql'));
  await cloudPool.query(`
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
  `);

  // 2. Start isolated PostgREST pointing at the disposable Cloud DB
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
      `jwt-secret = "${postgrestJwtSecret}"`,
    ].join('\n'),
    { mode: 0o600 }
  );
  restProc = spawn(POSTGREST_BIN, [restConf], { stdio: 'ignore', windowsHide: true });
  await waitForHttp(`http://${HOST}:${restPort}/`);

  // Tiny /rest/v1 prefix-stripping proxy so @supabase/supabase-js talks to standalone PostgREST.
  const proxyPort = await freePort();
  restProxy = createHttpServer((req, res) => {
    const rawUrl = req.url || '/';
    const stripped = rawUrl.startsWith('/rest/v1/') ? rawUrl.slice('/rest/v1'.length) : rawUrl === '/rest/v1' ? '/' : rawUrl;
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      try {
        const headers = { ...req.headers, host: `${HOST}:${restPort}` };
        const upstream = await realFetchForProxy(`http://${HOST}:${restPort}${stripped}`, {
          method: req.method,
          headers,
          body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
        });
        res.statusCode = upstream.status;
        upstream.headers.forEach((value, key) => {
          if (key.toLowerCase() !== 'transfer-encoding' && key.toLowerCase() !== 'content-encoding') {
            res.setHeader(key, value);
          }
        });
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.end(buf);
      } catch {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ message: 'PostgREST unreachable' }));
      }
    });
  });
  const realFetchForProxy = globalThis.fetch;
  await new Promise((resolve) => restProxy.listen(proxyPort, HOST, resolve));

  // 3. Configure environment for Cloud backend talking to real PostgREST
  Object.assign(process.env, {
    NODE_ENV: 'test',
    CLOUD_MODE: 'true',
    BILLING_HOLD: 'false',
    BILLING_ENABLED: 'true',
    WP_PROMOTIONS_ENABLED: 'false',
    SUPABASE_URL: `http://${HOST}:${proxyPort}`,
    SUPABASE_SERVICE_KEY: serviceRoleJwt,
    JWT_SECRET: appJwtSecret,
    RAZORPAY_KEY_ID: 'rzp_test_local_fixture',
    RAZORPAY_KEY_SECRET: 'rzp_test_secret_local_fixture',
    RESEND_API_KEY: 're_test_local_fixture',
    RESEND_FROM_EMAIL: 'noreply@example.test',
    FRONTEND_URL: 'http://localhost:5173',
    BACKEND_URL: 'http://localhost:3000',
  });

  // Intercept only external Resend API calls to count actual downgrade email dispatches.
  const realFetch = globalThis.fetch;
  let downgradeEmailsSent = 0;
  let totalResendCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = typeof url === 'string' ? new URL(url) : url instanceof URL ? url : new URL(url.url);
    if (parsed.hostname === 'api.resend.com') {
      totalResendCalls += 1;
      const body = options?.body ? JSON.parse(String(options.body)) : {};
      if (String(body.subject || '').includes('Your Plan Has Been Updated')) {
        downgradeEmailsSent += 1;
      }
      return new Response(JSON.stringify({ id: `email_fixture_${totalResendCalls}` }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return realFetch(url, options);
  });

  const { default: createApp } = await import('../packages/server/src/app.js');
  const { default: jwt } = await import('jsonwebtoken');

  // Create verified paid test user and active session in real PostgreSQL
  const createPaidUser = async (email, plan = 'pro') => {
    const { rows } = await cloudPool.query(
      `INSERT INTO users(email, name, plan, is_verified) VALUES ($1, $2, $3, true) RETURNING id, email, plan`,
      [email, 'Downgrade Tester', plan]
    );
    const user = rows[0];
    const tokenId = randomBytes(16).toString('hex');
    await cloudPool.query(
      `INSERT INTO user_sessions(user_id, token_id, user_agent, ip, expires_at)
       VALUES ($1, $2, 'node-test', '127.0.0.1', now() + interval '1 day')`,
      [user.id, tokenId]
    );
    const token = jwt.sign(
      { userId: user.id, id: user.id, email: user.email, plan: user.plan, jti: tokenId, purpose: 'session' },
      appJwtSecret,
      { expiresIn: '1h' }
    );
    return { user, token };
  };

  const countActivity = async (userId) => {
    const { rows } = await cloudPool.query(
      `SELECT count(*)::int AS n FROM activity_logs WHERE user_id = $1 AND action = 'subscription.downgraded'`,
      [userId]
    );
    return rows[0].n;
  };

  const countPayments = async () => {
    const p = await cloudPool.query('SELECT count(*)::int AS n FROM payments');
    const o = await cloudPool.query('SELECT count(*)::int AS n FROM payment_orders');
    return { payments: p.rows[0].n, orders: o.rows[0].n };
  };

  const getPlan = async (userId) => {
    const { rows } = await cloudPool.query('SELECT plan FROM users WHERE id = $1', [userId]);
    return rows[0]?.plan;
  };

  cloudServer = createApp().listen(0, HOST);
  await new Promise((resolve) => cloudServer.once('listening', resolve));
  const baseUrl = `http://${HOST}:${cloudServer.address().port}`;

  const postDowngrade = (token, body = { planId: 'nano' }) =>
    fetch(`${baseUrl}/api/v1/payment/downgrade`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });

  // Scenario 1: Single downgrade from Pro to Nano
  const u1 = await createPaidUser('single-downgrade@example.test', 'pro');
  const beforePayments = await countPayments();
  const res1 = await postDowngrade(u1.token, { planId: 'nano' });
  const body1 = await res1.json();
  assert.equal(res1.status, 200, JSON.stringify(body1));
  assert.equal(body1.message, 'Plan downgraded successfully');
  assert.equal(body1.plan, 'nano');
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(await getPlan(u1.user.id), 'nano');
  assert.equal(await countActivity(u1.user.id), 1);
  assert.equal(downgradeEmailsSent, 1);

  // Scenario 2: Repeated downgrade when already on Nano
  const res2 = await postDowngrade(u1.token, { planId: 'nano' });
  const body2 = await res2.json();
  assert.equal(res2.status, 200, JSON.stringify(body2));
  assert.equal(body2.message, 'Already on Nano plan');
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(await getPlan(u1.user.id), 'nano');
  assert.equal(await countActivity(u1.user.id), 1);
  assert.equal(downgradeEmailsSent, 1);

  // Scenario 8: Entitlement refresh following downgrade (live DB plan reflected in session + project access)
  const sessRes = await fetch(`${baseUrl}/api/v1/auth/session`, {
    headers: { Authorization: `Bearer ${u1.token}` },
  });
  const sessBody = await sessRes.json();
  assert.equal(sessRes.status, 200);
  assert.equal(sessBody.authenticated, true);
  assert.equal(sessBody.user.plan, 'nano');

  // Scenario 3: 10 simultaneous downgrade requests from Pro
  const u10 = await createPaidUser('race-10@example.test', 'pro');
  const emailsBefore10 = downgradeEmailsSent;
  const results10 = await Promise.all(Array.from({ length: 10 }, () => postDowngrade(u10.token, { planId: 'nano' })));
  const payloads10 = await Promise.all(results10.map((r) => r.json()));
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(results10.every((r) => r.status === 200), payloads10.map((p) => JSON.stringify(p)).join('\n'));
  assert.equal(payloads10.filter((p) => p.message === 'Plan downgraded successfully').length, 1);
  assert.equal(payloads10.filter((p) => p.message === 'Already on Nano plan').length, 9);
  assert.equal(await getPlan(u10.user.id), 'nano');
  assert.equal(await countActivity(u10.user.id), 1);
  assert.equal(downgradeEmailsSent - emailsBefore10, 1);

  // Scenario 4: 20 simultaneous downgrade requests from Max
  const u20 = await createPaidUser('race-20@example.test', 'max');
  const emailsBefore20 = downgradeEmailsSent;
  const results20 = await Promise.all(Array.from({ length: 20 }, () => postDowngrade(u20.token, { planId: 'nano' })));
  const payloads20 = await Promise.all(results20.map((r) => r.json()));
  await new Promise((r) => setTimeout(r, 250));
  assert.ok(results20.every((r) => r.status === 200), payloads20.map((p) => JSON.stringify(p)).join('\n'));
  assert.equal(payloads20.filter((p) => p.message === 'Plan downgraded successfully').length, 1);
  assert.equal(payloads20.filter((p) => p.message === 'Already on Nano plan').length, 19);
  assert.equal(await getPlan(u20.user.id), 'nano');
  assert.equal(await countActivity(u20.user.id), 1);
  assert.equal(downgradeEmailsSent - emailsBefore20, 1);
  assert.deepEqual(await countPayments(), beforePayments);

  // Scenario 5: Failed database update (real PostgreSQL CHECK constraint violation)
  const uFail = await createPaidUser('db-fail@example.test', 'pro');
  const emailsBeforeFail = downgradeEmailsSent;
  await cloudPool.query(
    `ALTER TABLE users ADD CONSTRAINT fixture_block_downgrade CHECK (email <> 'db-fail@example.test' OR plan <> 'nano')`
  );
  const resFail = await postDowngrade(uFail.token, { planId: 'nano' });
  const bodyFail = await resFail.json();
  await cloudPool.query('ALTER TABLE users DROP CONSTRAINT fixture_block_downgrade');
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(resFail.status >= 400 && resFail.status < 600, JSON.stringify(bodyFail));
  assert.equal(bodyFail.success, false);
  assert.equal(await getPlan(uFail.user.id), 'pro');
  assert.equal(await countActivity(uFail.user.id), 0);
  assert.equal(downgradeEmailsSent - emailsBeforeFail, 0);

  // Scenario 6: Unauthorized downgrade request
  const resUnauth = await postDowngrade(null, { planId: 'nano' });
  assert.equal(resUnauth.status, 401);
  const resBadToken = await postDowngrade('invalid.jwt.token', { planId: 'nano' });
  assert.equal(resBadToken.status, 401);

  // Scenario 7: Community billing-disabled behavior (real server app with CLOUD_MODE=false)
  const commCheck = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
      import assert from 'node:assert/strict';
      const { default: createApp } = await import('./packages/server/src/app.js');
      const server = createApp().listen(0, '127.0.0.1');
      await new Promise((r) => server.once('listening', r));
      try {
        const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1/payment/downgrade', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({ planId: 'nano' }),
        });
        const body = await res.json();
        assert.equal(res.status, 503);
        assert.equal(body.code, 'BILLING_DISABLED');
      } finally {
        await new Promise((r) => server.close(r));
      }
      `,
    ],
    {
      env: {
        ...process.env,
        CLOUD_MODE: 'false',
        BILLING_HOLD: 'true',
        BILLING_ENABLED: 'false',
      },
      encoding: 'utf8',
      windowsHide: true,
    }
  );
  assert.equal(typeof commCheck, 'string');
});
