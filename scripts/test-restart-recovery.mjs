// Native PostgreSQL + PostgREST + Express restart and failure recovery integration test.
// Verifies persistence, structured errors during DB outage, recovery, deduplication, and session behavior.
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

test('Service restart and temporary database outage recovery', async (t) => {
  assert.ok(existsSync(POSTGREST_BIN) || !process.platform.startsWith('win'), `Missing PostgREST at ${POSTGREST_BIN}`);

  const tempDir = mkdtempSync(join(tmpdir(), 'webpulse-restart-pg-'));
  const pgData = join(tempDir, 'data');
  const pgLog = join(tempDir, 'pg.log');
  const pgPwFile = join(tempDir, 'pw');
  const pgPassword = randomBytes(24).toString('hex');
  const pgPort = await freePort();
  const restPort = await freePort();
  const proxyPort = await freePort();
  const pgrstSecret = randomBytes(32).toString('hex');
  const appJwtSecret = randomBytes(32).toString('hex');
  const serviceRoleJwt = signHs256({ role: 'service_role', iat: Math.floor(Date.now() / 1000) }, pgrstSecret);

  let pgStarted = false;
  let restProc = null;
  let restProxy = null;
  let server = null;
  let rootPool = null;
  let dbPool = null;

  const restConf = join(tempDir, 'postgrest.conf');
  const startPostgrest = async () => {
    restProc = spawn(POSTGREST_BIN, [restConf], { stdio: 'ignore', windowsHide: true });
    await waitForHttp(`http://${HOST}:${restPort}/`);
  };
  const stopPostgrest = async () => {
    if (restProc && restProc.exitCode === null) {
      restProc.kill('SIGTERM');
      await new Promise((r) => restProc.once('exit', r));
    }
    restProc = null;
  };

  t.after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (restProxy) await new Promise((r) => restProxy.close(r));
    await stopPostgrest();
    if (dbPool) await dbPool.end().catch(() => {});
    if (rootPool) await rootPool.end().catch(() => {});
    if (pgStarted) {
      try {
        runPg('pg_ctl', '-D', pgData, '-m', 'fast', '-w', 'stop');
      } catch {
        // best effort
      }
    }
    rmSync(tempDir, { recursive: true, force: true });
  });

  // Start PostgreSQL
  writeFileSync(pgPwFile, pgPassword, { mode: 0o600 });
  runPg('initdb', '-D', pgData, '-U', 'postgres', '-A', 'scram-sha-256', `--pwfile=${pgPwFile}`, '-E', 'UTF8', '--locale=C');
  const pgOpts = `-h ${HOST} -p ${pgPort}${process.platform === 'win32' ? '' : ' -c unix_socket_directories='}`;
  runPg('pg_ctl', '-D', pgData, '-l', pgLog, '-o', pgOpts, '-w', 'start');
  pgStarted = true;

  rootPool = new Pool({ host: HOST, port: pgPort, user: 'postgres', password: pgPassword, database: 'postgres', ssl: false, max: 10 });
  await rootPool.query('CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;');
  await rootPool.query('CREATE DATABASE community');

  dbPool = new Pool({ host: HOST, port: pgPort, user: 'postgres', password: pgPassword, database: 'community', ssl: false, max: 15 });
  await dbPool.query(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT null::uuid';
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS 'SELECT null::jsonb';
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
  `);
  const readSql = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  await dbPool.query(readSql('../supabase/community_core_schema.sql'));
  await dbPool.query(readSql('./acceptance/permissions.sql'));
  await dbPool.query(`
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
  `);

  writeFileSync(
    restConf,
    [
      `db-uri = "postgres://postgres:${pgPassword}@${HOST}:${pgPort}/community"`,
      'db-schemas = "public"',
      'db-anon-role = "anon"',
      'db-pool = 10',
      `server-host = "${HOST}"`,
      `server-port = ${restPort}`,
      `jwt-secret = "${pgrstSecret}"`,
    ].join('\n'),
    { mode: 0o600 }
  );
  await startPostgrest();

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
    CLOUD_MODE: 'false',
    BILLING_HOLD: 'true',
    BILLING_ENABLED: 'false',
    SUPABASE_URL: `http://${HOST}:${proxyPort}`,
    SUPABASE_SERVICE_KEY: serviceRoleJwt,
    JWT_SECRET: appJwtSecret,
    FRONTEND_URL: 'http://localhost:5173',
    BACKEND_URL: 'http://localhost:3000',
  });

  const { default: createApp } = await import('../packages/server/src/app.js');
  const { default: jwt } = await import('jsonwebtoken');

  let baseUrl;
  const startBackend = async () => {
    server = createApp().listen(0, HOST);
    await new Promise((r) => server.once('listening', r));
    baseUrl = `http://${HOST}:${server.address().port}`;
  };
  const stopBackend = async () => {
    if (server) {
      await new Promise((r) => server.close(r));
      server = null;
    }
  };

  await startBackend();

  // Seed user, session, project, and initial event
  const user = (await dbPool.query(
    `INSERT INTO public.users(email, name, is_verified) VALUES ('recovery@example.test', 'Recovery', true) RETURNING id, email`
  )).rows[0];
  const jti = randomBytes(16).toString('hex');
  await dbPool.query(
    `INSERT INTO public.user_sessions(user_id, token_id, user_agent, ip, expires_at) VALUES ($1, $2, 'node-test', '127.0.0.1', now() + interval '1 day')`,
    [user.id, jti]
  );
  const token = jwt.sign(
    { userId: user.id, id: user.id, email: user.email, plan: null, jti, purpose: 'session' },
    appJwtSecret,
    { expiresIn: '1h' }
  );
  const created = (await dbPool.query(
    `SELECT public.create_project_with_quota($1, 'RecoveryProj', 'trk_recovery_1', 'https://example.test', null, false) AS r`,
    [user.id]
  )).rows[0].r;
  const projectId = created.project.id;

  const hit = async (eventId) =>
    (await dbPool.query(
      `SELECT public.record_analytics_hit($1, $2, '2026-12', 100000, $3, false, $4) AS r`,
      [
        user.id,
        projectId,
        eventId,
        JSON.stringify({
          type: 'pageview',
          path: '/home',
          visitor: { session_id: 'vs_rec', page_url: 'https://example.test/home', ip_address: '127.0.0.1' },
        }),
      ]
    )).rows[0].r;

  assert.equal((await hit('evt_rec_1')).allowed, true);

  // 1. Restart backend -> session and project persist
  await stopBackend();
  await startBackend();
  const s1 = await fetch(`${baseUrl}/api/v1/auth/session`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(s1.status, 200);
  assert.equal((await s1.json()).authenticated, true);
  const p1 = await fetch(`${baseUrl}/api/v1/projects`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(p1.status, 200);
  assert.deepEqual((await p1.json()).map((p) => p.id), [projectId]);

  // 2. Temporary PostgREST outage -> structured error (not silent success, no crash)
  await stopPostgrest();
  const outageRes = await fetch(`${baseUrl}/api/v1/projects`, { headers: { Authorization: `Bearer ${token}` } });
  assert.ok(outageRes.status >= 500 && outageRes.status < 600, `Expected 5xx during outage, got ${outageRes.status}`);
  const outageBody = await outageRes.json();
  assert.ok(outageBody.error || outageBody.message, 'Expected structured JSON error body during outage');

  // 3. Restart PostgREST -> recovery
  await startPostgrest();
  const recRes = await fetch(`${baseUrl}/api/v1/projects`, { headers: { Authorization: `Bearer ${token}` } });
  const recBody = await recRes.json();
  assert.equal(recRes.status, 200, JSON.stringify(recBody));
  assert.deepEqual(recBody.map((p) => p.id), [projectId]);

  // 4. Restart PostgreSQL cleanly -> no duplicate events, session valid, usage accurate
  await dbPool.end();
  await rootPool.end();
  runPg('pg_ctl', '-D', pgData, '-m', 'fast', '-l', pgLog, '-o', pgOpts, '-w', 'restart');
  dbPool = new Pool({ host: HOST, port: pgPort, user: 'postgres', password: pgPassword, database: 'community', ssl: false, max: 15 });
  rootPool = new Pool({ host: HOST, port: pgPort, user: 'postgres', password: pgPassword, database: 'postgres', ssl: false, max: 10 });
  await stopPostgrest();
  await startPostgrest();

  // Re-sending same event id after full restart must deduplicate
  const dup = await hit('evt_rec_1');
  assert.equal(dup.duplicate, true);
  // New event increments usage cleanly
  assert.equal((await hit('evt_rec_2')).allowed, true);
  const usage = (await dbPool.query('SELECT views, count FROM public.usages WHERE project_id = $1', [projectId])).rows[0];
  assert.equal(Number(usage.views), 2);
  assert.equal(Number(usage.count), 2);

  // Session still valid after full DB + PostgREST restart
  const s2 = await fetch(`${baseUrl}/api/v1/auth/session`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(s2.status, 200);
  assert.equal((await s2.json()).authenticated, true);
});
