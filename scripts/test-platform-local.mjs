// A disposable loopback-only platform drill. Never read deployment configuration.
import './acceptance/local-environment.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { gateway } from '../packages/status-web/src/server.js';
import { platformReader } from '../packages/status-web/src/platform.js';
import { names, observe } from '../packages/status-worker/src/platform/observer.js';

process.env.EDITION = 'cloud';
const { startLocalDatabase, freePort, killProc, waitForHttp } = await import('./acceptance/local-database.mjs');
const host = '127.0.0.1';
const origin = async () => 'http://' + host + ':' + (await freePort());
const servers = new Set();
async function listen(url, server) {
  server.listen(Number(new URL(url).port), host);
  await once(server, 'listening');
  servers.add(server);
  return server;
}
async function stop(server) {
  if (!servers.delete(server)) return;
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
const token = () => randomBytes(32).toString('hex');
const dir = mkdtempSync(join(tmpdir(), 'wp-platform-'));
const config = {
  marketing: await origin(),
  v1: await origin(),
  api: await origin(),
  token: token(),
  sink: join(dir, 'probe.db'),
};
const fixture = await startLocalDatabase();
const db = fixture.dbPool;
const children = new Set();
let browser;
function launch(args, env) {
  const child = spawn(process.execPath, args, {
    windowsHide: true,
    stdio: 'ignore',
    env: { SystemRoot: process.env.SystemRoot, ...env },
  });
  children.add(child);
  return child;
}
async function terminate(child) {
  if (child.exitCode === null && !child.signalCode) {
    const exit = once(child, 'exit');
    killProc(child);
    await exit;
  }
  children.delete(child);
}
async function until(check) {
  const end = Date.now() + 12000;
  while (Date.now() < end) {
    if (await check()) return;
    await sleep(80);
  }
  throw Error('Local drill timed out');
}
async function contents() {
  const { rows } = await db.query(
    "select quote_ident(tablename) as name from pg_tables where schemaname='public' order by tablename",
  );
  return Promise.all(
    rows.map(
      async ({ name }) =>
        (await db.query('select to_jsonb(t) as data from public.' + name + ' t order by 1')).rows,
    ),
  );
}
try {
  await db.query(
    'create role wp_fixture_read nologin; grant usage on schema public to wp_fixture_read; grant select(id) on projects,user_sessions to wp_fixture_read',
  );
  const owner = randomUUID(),
    org = randomUUID();
  await db.query("insert into users(id,email) values ($1,'owner@example.test')", [owner]);
  await db.query("insert into organizations(id,owner_id,name) values ($1,$2,'Local')", [org, owner]);
  for (const slug of ['platform', 'webpulse']) {
    await assert.rejects(
      db.query("insert into status_pages(organization_id,name,slug) values ($1,'Local',$2)", [org, slug]),
      { code: '23514' },
    );
  }
  Object.assign(process.env, {
    CLOUD_MODE: 'true',
    BILLING_HOLD: 'true',
    BILLING_ENABLED: 'false',
    JWT_SECRET: fixture.appJwtSecret,
    SUPABASE_SERVICE_KEY: fixture.serviceRoleJwt,
    SUPABASE_URL: 'http://' + host + ':' + fixture.proxyPort,
    WP_PLATFORM_DIAGNOSTICS: 'true',
    WP_PLATFORM_DIAGNOSTIC_TOKEN: config.token,
    WP_PLATFORM_READ_KEY: fixture.diagnosticJwt,
    FRONTEND_URL: config.v1,
    BACKEND_URL: config.api,
  });
  const { default: createApp } = await import('../packages/server/src/app.js');
  const api = await listen(config.api, createServer(createApp()));
  let broken = false;
  for (const [key, folder] of Object.entries({ marketing: 'marketing', v1: 'web-v1' })) {
    const html = readFileSync('packages/' + folder + '/index.html');
    await listen(
      config[key],
      createServer((req, res) => {
        assert.equal(req.headers.authorization, undefined);
        assert.equal(req.headers.cookie, undefined);
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(broken && key === 'marketing' ? 'Wrong application' : html);
      }),
    );
  }
  const before = await contents();
  const healthy = await observe(config);
  assert.deepEqual(healthy.checks, Object.fromEntries(Object.keys(names).map((k) => [k, 'operational'])));
  const sink = new DatabaseSync(config.sink, { readOnly: true });
  assert.ok(sink.prepare('select observed_at from synthetic_probe').get().observed_at >= healthy.observedAt);
  sink.close();
  assert.equal((await observe({ ...config, sink: null })).checks.ingestion, 'unknown');
  broken = true;
  const bad = await observe({ ...config, token: token() });
  assert.equal(bad.checks.marketing, 'partial_outage');
  for (const k of ['api', 'authentication', 'database', 'billing', 'ingestion'])
    assert.equal(bad.checks[k], 'unknown');
  broken = false;
  assert.deepEqual(await contents(), before);
  console.log(
    'Seven platform checks, shell mismatch, unknown diagnostics, reserved slugs and isolated receipt passed. All ' +
      before.length +
      ' public tables unchanged.',
  );
  const workerPort = await freePort();
  const workerReady = 'http://' + host + ':' + workerPort + '/health/ready';
  const password = token();
  await db.query(
    "create role wp_local_runner login noinherit password '" +
      password +
      "'; grant wp_status_worker to wp_local_runner",
  );
  const worker = launch(['packages/status-worker/src/main.js'], {
    WP_STATUS_WORKER_ENABLED: 'true',
    WP_STATUS_HEALTH_PORT: String(workerPort),
    WP_STATUS_DATABASE_URL:
      'postgresql://wp_local_runner:' + password + '@127.0.0.1:' + db.options.port + '/cloud',
  });
  assert.equal((await waitForHttp(workerReady, 10000)).status, 200);
  const site = await origin(),
    control = await origin(),
    alerts = await origin();
  const observerToken = token(),
    operatorToken = token(),
    alertToken = token();
  const snapshot = join(dir, 'public.json'),
    key = join(dir, 'key.pem');
  const keys = generateKeyPairSync('ed25519');
  writeFileSync(key, keys.privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
  const pub = keys.publicKey.export({ format: 'pem', type: 'spki' });
  let reader = platformReader(snapshot, pub),
    offset = 0;
  const cookies = [];
  const web = gateway({ site, platform: () => reader(Date.now() + offset) });
  web.on('request', (req) => cookies.push(req.headers.cookie));
  await listen(site, web);
  const status = async () => (await (await fetch(site + '/api/v1/platform/status')).json()).data;
  assert.equal((await status()).summary.status, 'unknown');
  for (const path of ['/p/platform', '/p/webpulse', '/operator'])
    assert.equal((await fetch(site + path)).status, 404);
  assert.equal((await fetch(site + '/api/v1/platform/status', { method: 'POST' })).status, 405);
  const deliveries = [];
  await listen(
    alerts,
    createServer(async (req, res) => {
      assert.equal(req.headers.authorization, 'Bearer ' + alertToken);
      assert.equal(req.url, '/alerts');
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      deliveries.push(JSON.parse(Buffer.concat(chunks).toString()));
      res.writeHead(204);
      res.end();
    }),
  );
  const alertEnv = { WP_ALERT_ORIGIN: alerts, WP_ALERT_TOKEN: alertToken };
  const cli = 'packages/status-worker/src/platform/cli.js';
  launch([cli, 'control'], {
    ...alertEnv,
    WP_CONTROL_PORT: new URL(control).port,
    WP_OBSERVER_TOKEN: observerToken,
    WP_OPERATORS: JSON.stringify({ responder: operatorToken }),
    WP_SIGNING_KEY_FILE: key,
    WP_SNAPSHOT_FILE: snapshot,
    WP_JOURNAL_FILE: join(dir, 'journal.db'),
  });
  assert.equal((await waitForHttp(control + '/operator', 10000)).status, 403);
  const operator = async (input) => {
    const revision = (await status()).revision;
    const response = await fetch(control + '/operator', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + operatorToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision, reason: 'Confidential drill notes', ...input }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).data;
  };
  async function cycle() {
    const previous = (await status()).revision;
    const child = launch([cli, 'observe'], {
      WP_MARKETING_ORIGIN: config.marketing,
      WP_V1_ORIGIN: config.v1,
      WP_API_ORIGIN: config.api,
      WP_CONTROL_ORIGIN: control,
      WP_OBSERVER_TOKEN: observerToken,
      WP_PLATFORM_DIAGNOSTIC_TOKEN: config.token,
      WP_PROBE_FILE: config.sink,
    });
    await until(async () => (await status()).revision > previous);
    await terminate(child);
    return status();
  }
  assert.equal((await cycle()).summary.status, 'operational');
  await terminate(worker);
  await assert.rejects(fetch(workerReady));
  // Idle PostgreSQL clients are disconnected by the deliberate fast stop.
  db.on('error', (error) =>
    assert.match(error.message, /terminating connection|Connection terminated|ECONNRESET/),
  );
  await fixture.stopDatabase();
  await assert.rejects(db.query('select 1'));
  const ready = await fetch(config.api + '/health/ready', {
    headers: { authorization: 'Bearer ' + config.token },
  });
  assert.equal(ready.status, 503);
  // PostgREST can return 400 on the first reset connection, then 503 during reconnect.
  assert.ok(['failed', 'unknown'].includes((await ready.json()).details.database));
  const dependency = await observe(config);
  assert.ok(['partial_outage', 'unknown'].includes(dependency.checks.database));
  assert.equal(dependency.checks.api, 'degraded');
  await stop(api);
  await assert.rejects(fetch(config.api + '/health'));
  broken = true;
  const outage = await cycle();
  assert.equal(outage.summary.status, 'major_outage');
  assert.equal(outage.components.items.find((c) => c.id === 'database').status, 'unknown');
  const incident = outage.incidents.items.find((i) => i.component_ids.includes('api'));
  await operator({ action: 'update', id: incident.id, message: 'Our team is restoring API access.' });
  await operator({ action: 'override', status: 'major_outage', until: Date.now() + 600000 });
  const manual = await operator({
    action: 'open',
    components: ['api'],
    title: 'Delayed reports',
    severity: 'degraded',
  });
  await until(() => deliveries.some((d) => d.component === 'api' && d.status === 'major_outage'));
  // New reader and new browser contexts have no pre-outage data.
  reader = platformReader(snapshot, pub);
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright-core');
  const axe = require('axe-core');
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_BIN ||
      (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome'),
    args: [
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
      '--disable-background-networking',
    ],
  });
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (req) => assert.equal(new URL(req.url()).origin, site));
    await page.context().addCookies([
      { name: 'token', value: 'synthetic-only', url: 'http://localhost:3000', httpOnly: true },
      { name: 'token', value: 'fixture', url: 'https://api.webpulse.test', httpOnly: true },
    ]);
    assert.deepEqual(await page.context().cookies('https://status.webpulse.test'), []);
    // Negative control. A parent-domain cookie would reach a sibling status host.
    await page
      .context()
      .addCookies([{ name: 'broad', value: 'fixture', domain: '.webpulse.test', path: '/', httpOnly: true }]);
    assert.deepEqual(
      (await page.context().cookies('https://status.webpulse.test')).map((c) => c.name),
      ['broad'],
    );
    const response = await page.goto(site);
    assert.equal(response.status(), 200);
    assert.equal(response.headers()['set-cookie'], undefined);
    assert.equal(await page.locator('h1').innerText(), 'Major outage');
    await page.getByText('Our team is restoring API access.').waitFor();
    const titles = await page.locator('#components .component-title h3').allTextContents();
    assert.deepEqual(titles.sort(), Object.values(names).sort());
    assert.equal(titles.length, 7);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: join(tmpdir(), 'wp-status-platform-' + width + '.png') });
    await page.evaluate(axe.source);
    const violations = await page.evaluate(async () =>
      (await window.axe.run(document)).violations.map((v) => v.id),
    );
    assert.deepEqual(violations, []);
    assert.deepEqual(errors, []);
    await page.close();
  }
  assert.ok(cookies.every((c) => !c));
  assert.doesNotMatch(
    JSON.stringify(await status()),
    /Confidential|127\.0\.0\.1|projects|user_sessions|responder|Bearer|\/health/,
  );
  console.log(
    'Simultaneous API, PostgreSQL and customer worker outage confirmed. Fresh desktop/mobile pages, alerts, operator update, axe and cookie isolation passed.',
  );
  await operator({ action: 'clear' });
  await operator({ action: 'resolve', id: manual.id, message: 'The backlog has cleared.' });
  broken = false;
  const partial = await cycle();
  assert.equal(partial.summary.status, 'major_outage');
  assert.ok(partial.incidents.items.some((i) => i.component_ids.includes('marketing') && i.resolved_at));
  await until(() => deliveries.some((d) => d.component === 'marketing' && d.status === 'operational'));
  offset = 181000;
  const stale = await status();
  assert.equal(stale.summary.status, 'unknown');
  assert.equal(stale.summary.last_observation_at, partial.summary.last_observation_at);
  assert.match(await (await fetch(site)).text(), /Stale observations/);
  const watcher = launch([cli, 'watch'], { ...alertEnv, WP_STATUS_SITE_ORIGIN: site });
  await until(() => deliveries.some((d) => d.component === 'observer' && d.status === 'stale'));
  await terminate(watcher);
  offset = 0;
  fixture.startDatabase();
  await listen(config.api, createServer(createApp()));
  const recovery = await cycle();
  assert.equal(recovery.summary.status, 'operational');
  assert.ok(recovery.incidents.items.length >= 3 && recovery.incidents.items.every((i) => i.resolved_at));
  assert.equal(
    recovery.history.reduce((n, d) => n + d.completed + d.missing, 0),
    4 * Object.keys(names).length,
  );
  await until(() => deliveries.some((d) => d.component === 'api' && d.status === 'operational'));
  const recovered = await browser.newPage();
  await recovered.goto(site);
  assert.equal(await recovered.locator('h1').innerText(), 'All systems operational');
  await recovered.locator('#incidents').getByText('Our team is restoring API access.').waitFor();
  console.log(
    'Website recovery during total outage, heartbeat alert after simulated feed expiry, API recovery, history and recovery alert passed.',
  );
} finally {
  await browser?.close();
  for (const child of children) await terminate(child);
  for (const s of servers) await stop(s);
  await fixture.close();
  rmSync(dir, { recursive: true, force: true });
}
