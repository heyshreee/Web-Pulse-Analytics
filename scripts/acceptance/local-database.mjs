import './local-environment.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const EDITION = (process.env.EDITION || 'community').toLowerCase();
const IS_CLOUD = EDITION === 'cloud';
if (!['community', 'cloud'].includes(EDITION)) {
  throw new Error(`Invalid EDITION=${EDITION}. Use community or cloud.`);
}

const HOST = '127.0.0.1';
const windowsTools = process.platform === 'win32' && process.env.LOCALAPPDATA
  ? join(process.env.LOCALAPPDATA, 'WebPulseLocal') : null;
const embedded = windowsTools && join(windowsTools, 'node_modules/@embedded-postgres/windows-x64/native/bin');
const PG_BIN = process.env.PG_BIN || (embedded && existsSync(join(embedded, 'initdb.exe')) ? embedded : '');
const POSTGREST_BIN =
  process.env.POSTGREST_BIN ||
  (process.platform === 'win32'
    ? join(process.env.LOCALAPPDATA || '', 'WebPulseLocal', 'rest', 'postgrest.exe')
    : 'postgrest');
export function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.on('error', rej);
    s.listen(0, HOST, () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
  });
}

function b64u(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function signHs256(payload, secret) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const b = b64u(JSON.stringify(payload));
  const sig = b64u(createHmac('sha256', secret).update(`${h}.${b}`).digest());
  return `${h}.${b}.${sig}`;
}

export async function waitForHttp(url, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (res.status < 500) return res;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const runPg = (exe, ...args) =>
  execFileSync(join(PG_BIN, exe), args, { encoding: 'utf8', windowsHide: true, stdio: 'ignore' });

export function killProc(proc) {
  if (!proc || proc.exitCode !== null) return;
  try {
    if (process.platform === 'win32' && proc.pid) {
      execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    // already gone
  }
}
export async function startLocalDatabase() {
  const { Pool } = require(require.resolve('pg', { paths: windowsTools ? [REPO_ROOT, windowsTools] : [REPO_ROOT] }));
  const tempDir = mkdtempSync(join(tmpdir(), `wp-browser-${EDITION}-`));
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
  let dbPool = null;
  let rootPool = null;
  async function close() {
    if (restProxy) await new Promise((r) => restProxy.close(r));
    killProc(restProc);
    if (dbPool) await dbPool.end().catch(() => {});
    if (rootPool) await rootPool.end().catch(() => {});
    if (pgStarted) {
      runPg('pg_ctl', '-D', pgData, '-m', 'fast', '-w', 'stop');
    }
    rmSync(tempDir, { recursive: true, force: true });
  }
  try {
    // 1. Disposable PostgreSQL
    writeFileSync(pgPwFile, pgPassword, { mode: 0o600 });
    runPg(
      'initdb',
      '-D',
      pgData,
      '-U',
      'postgres',
      '-A',
      'scram-sha-256',
      `--pwfile=${pgPwFile}`,
      '-E',
      'UTF8',
      '--locale=C',
    );
    const pgOpts = `-h ${HOST} -p ${pgPort}${process.platform === 'win32' ? '' : ' -c unix_socket_directories='}`;
    runPg('pg_ctl', '-D', pgData, '-l', pgLog, '-o', pgOpts, '-w', 'start');
    pgStarted = true;

    rootPool = new Pool({
      host: HOST,
      port: pgPort,
      user: 'postgres',
      password: pgPassword,
      database: 'postgres',
      ssl: false,
      max: 10,
    });
    await rootPool.query(
      'CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;',
    );
    await rootPool.query(`CREATE DATABASE ${EDITION}`);

    dbPool = new Pool({
      host: HOST,
      port: pgPort,
      user: 'postgres',
      password: pgPassword,
      database: EDITION,
      ssl: false,
      max: 20,
    });
    await dbPool.query(`
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY);
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT null::uuid';
      CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS 'SELECT null::jsonb';
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
    `);
    const readSql = (rel) => readFileSync(join(REPO_ROOT, rel), 'utf8');
    await dbPool.query(
      readSql(IS_CLOUD ? 'supabase/development_full_schema.sql' : 'supabase/community_core_schema.sql'),
    );
    await dbPool.query(readSql('scripts/acceptance/permissions.sql'));
    await dbPool.query(`
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
      GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
      ${IS_CLOUD ? 'REVOKE ALL ON status_subscribers,status_notifications FROM service_role;' : ''}
    `);

    // 2. PostgREST + /rest/v1 proxy
    const restConf = join(tempDir, 'postgrest.conf');
    writeFileSync(
      restConf,
      [
        `db-uri = "postgres://postgres:${pgPassword}@${HOST}:${pgPort}/${EDITION}"`,
        'db-schemas = "public"',
        'db-anon-role = "anon"',
        'db-pool = 20',
        `server-host = "${HOST}"`,
        `server-port = ${restPort}`,
        `jwt-secret = "${pgrstSecret}"`,
      ].join('\n'),
      { mode: 0o600 },
    );
    restProc = spawn(POSTGREST_BIN, [restConf], { stdio: 'ignore', windowsHide: true });
    await waitForHttp(`http://${HOST}:${restPort}/`);

    const realFetch = globalThis.fetch;
    restProxy = createHttpServer((req, res) => {
      const rawUrl = req.url || '/';
      const stripped = rawUrl.startsWith('/rest/v1/')
        ? rawUrl.slice('/rest/v1'.length)
        : rawUrl === '/rest/v1'
          ? '/'
          : rawUrl;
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
            if (k.toLowerCase() !== 'transfer-encoding' && k.toLowerCase() !== 'content-encoding')
              res.setHeader(k, v);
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
    const diagnosticJwt = signHs256({ role: 'wp_fixture_read', iat: Math.floor(Date.now() / 1000) }, pgrstSecret);
    // Drill only the disposable cluster initialized above. Preserve its files for recovery.
    async function stopDatabase() {
      if (rootPool) {
        await rootPool.end();
        rootPool = null;
      }
      runPg('pg_ctl', '-D', pgData, '-m', 'fast', '-w', 'stop');
      pgStarted = false;
    }
    function startDatabase() {
      runPg('pg_ctl', '-D', pgData, '-l', pgLog, '-o', pgOpts, '-w', 'start');
      pgStarted = true;
    }
    return { close, dbPool, tempDir, proxyPort, serviceRoleJwt, appJwtSecret, diagnosticJwt, stopDatabase, startDatabase };
  } catch (error) {
    await close();
    throw error;
  }
}
