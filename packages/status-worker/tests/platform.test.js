import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { journal, Invalid } from '../src/platform/journal.js';
import { control, heartbeat } from '../src/platform/control.js';
import { names, observe } from '../src/platform/observer.js';
import { post } from '../src/platform/transport.js';
import { hostedReader, platformReader } from '../../status-web/src/platform.js';

const observer = 'a'.repeat(40),
  operator = 'b'.repeat(40);
const configure = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'platform-'));
  const keys = generateKeyPairSync('ed25519');
  const settings = {
    file: join(dir, 'private.db'),
    snapshot: join(dir, 'public.json'),
    privateKey: keys.privateKey.export({ format: 'pem', type: 'pkcs8' }),
  };
  const publicKey = keys.publicKey.export({ format: 'pem', type: 'spki' });
  const read = () => platformReader(settings.snapshot, publicKey);
  const store = journal(settings);
  t.after(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { settings, read, store, publicKey };
};
const sample = (observedAt, updates = {}) => ({
  observedAt,
  checks: { ...Object.fromEntries(Object.keys(names).map((k) => [k, 'operational'])), ...updates },
});
test('independent HTTPS publication retains signed incidents through replay, tampering and feed loss', async (t) => {
  const { store, settings, publicKey } = configure(t);
  const origin = 'https://snapshot.example.test';
  assert.throws(() => hostedReader('http://snapshot.example.test', publicKey));
  assert.throws(() => hostedReader(origin + '/other', publicKey));
  assert.throws(() => hostedReader(origin, undefined));
  assert.throws(() => hostedReader(origin, settings.privateKey));
  let now = Date.now();
  store.write('observer', sample(now), now);
  const old = readFileSync(settings.snapshot, 'utf8');
  store.write('alice', {
    revision: 1, reason: 'Confirmed by operator', action: 'open', components: ['api'],
    title: 'Service interrupted', severity: 'major_outage',
  }, now);
  const outage = readFileSync(settings.snapshot, 'utf8');
  let body = outage;
  const calls = [];
  const get = async (url, options) => {
    calls.push({ url: url.href, options });
    if (!body) throw Error('offline');
    return new Response(body, { headers: { 'Content-Type': 'application/json' } });
  };
  const read = hostedReader(origin, publicKey, get, () => now);
  const [first, second] = await Promise.all([read(), read()]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, origin + '/snapshot.json');
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(first.summary.status, 'major_outage');
  assert.equal(second.incidents.items[0].title, 'Service interrupted');
  const forged = JSON.parse(outage);
  forged.value = JSON.stringify({ ...JSON.parse(forged.value), revision: 3, incidents: [] });
  for (body of [old, JSON.stringify(forged), 'x'.repeat(1048577), '']) {
    now += 60000;
    const view = await read();
    assert.equal(view.revision, 2);
    assert.equal(view.summary.status, 'major_outage');
    assert.equal(view.incidents.items[0].title, 'Service interrupted');
  }
  assert.equal(calls.length, 5);
  assert.equal((await read()).summary.stale, true);
  const cold = hostedReader(origin, publicKey, get, () => now);
  assert.equal((await cold()).summary.status, 'unknown');
});
test('frozen Beta cannot affect current status, totals or deliveries from an older journal', async (t) => {
  const { store, settings, read } = configure(t);
  const now = Date.now();
  store.write('observer', sample(now, { v2: 'major_outage' }), now);
  const legacy = store.read();
  assert.equal(legacy.history[0].completed, 7);
  assert.equal(legacy.history[0].successes, 7);
  assert.throws(() => store.write('observer', sample(now + 1, { extra: 'unknown' }), now + 1), Invalid);
  legacy.components.push({ id: 'v2', name: 'Beta dashboard', status: 'major_outage' });
  legacy.incidents.push({ component_ids: ['v2'], severity: 'major_outage', updates: [] });
  legacy.maintenance.push({ component_ids: ['v2', 'v1'], starts_at: new Date(now + 60000).toISOString(), ends_at: new Date(now + 120000).toISOString() });
  const db = new DatabaseSync(settings.file);
  try {
    db.prepare('UPDATE current SET value=? WHERE id=1').run(JSON.stringify(legacy));
    const enqueue = db.prepare('INSERT INTO alerts(value) VALUES (?)');
    for (let i = 0; i < 33; i++) enqueue.run(JSON.stringify({ component: 'v2', status: 'major_outage' }));
  } finally {
    db.close();
  }
  store.write('observer', sample(now + 2), now + 2);
  const view = read()(now + 2);
  assert.equal(view.summary.status, 'operational');
  assert.equal(view.components.items.length, 7);
  assert.deepEqual(view.incidents.items, []);
  assert.deepEqual(view.maintenance.items[0].component_ids, ['v1']);
  store.write('observer', sample(now + 3, { api: 'major_outage' }), now + 3);
  const sent = [];
  await store.flush(async (alert) => { sent.push(alert.component); });
  assert.deepEqual(sent, ['api']);
});

test('manual incidents affect only their components and preserve stronger observations', (t) => {
  const { store, read } = configure(t);
  const view = read();
  const now = Date.now();
  const status = (id) => view(now + 10).components.items.find((c) => c.id === id).status;
  const command = (input) =>
    store.write('alice', { revision: store.read().revision, reason: 'Confirmed by support', ...input }, now + 4);
  store.write('observer', sample(now), now);
  const { id } = command({ action: 'open', title: 'Intermittent errors', components: ['api'], severity: 'partial_outage' });
  assert.equal(status('api'), 'partial_outage');
  assert.equal(status('v1'), 'operational');
  store.write('observer', sample(now + 5, { api: 'major_outage' }), now + 5);
  assert.equal(status('api'), 'major_outage');
  store.write('observer', sample(now + 6), now + 6);
  assert.equal(status('api'), 'partial_outage');
  command({ action: 'resolve', id, message: 'Recovered' });
  assert.equal(status('api'), 'operational');
});
test('a failed atomic publication retries from the committed journal without another observation', (t) => {
  const { store, settings, read } = configure(t);
  const view = read();
  const now = Date.now();
  store.write('observer', sample(now), now);
  mkdirSync(settings.snapshot + '.next');
  assert.throws(() =>
    store.write(
      'alice',
      { action: 'override', revision: 1, reason: 'Confirmed', status: 'major_outage', until: now + 10000 },
      now,
    ),
  );
  assert.equal(view(now).revision, 1);
  assert.equal(store.read().revision, 2);
  rmSync(settings.snapshot + '.next', { recursive: true });
  store.retryPublication();
  assert.equal(view(now).summary.status, 'major_outage');
  assert.equal(view(now).revision, 2);
});
async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return 'http://127.0.0.1:' + server.address().port;
}

test('private commands use separate identities, revisions, validation and audit reasons', async (t) => {
  const { store, settings } = configure(t);
  assert.throws(() => control({ store, observer, operators: { alice: observer } }));
  const url = await listen(t, control({ store, observer, operators: { alice: operator } }));
  const send = (token, body, headers = {}) =>
    fetch(url + '/operator', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const cmd = {
    action: 'override',
    revision: 0,
    status: 'major_outage',
    reason: 'Private reason',
    until: Date.now() + 30000,
  };
  for (const token of [observer, 'tenant-owner-session']) assert.equal((await send(token, cmd)).status, 403);
  assert.equal((await send(operator, cmd, { cookie: 'session=tenant' })).status, 403);
  assert.equal((await send(operator, cmd, { origin: 'https://tenant.invalid' })).status, 403);
  assert.equal((await send(operator, { ...cmd, status: 'operational' })).status, 400);
  assert.equal((await send(operator, { ...cmd, reason: '' })).status, 400);
  assert.equal(store.read().revision, 0);
  assert.equal((await send(operator, cmd)).status, 200);
  assert.equal((await send(operator, cmd)).status, 400);
  assert.equal((await send(operator, { action: 'clear', revision: 1, reason: 'Verified' })).status, 200);
  assert.equal(store.read().override, null);
  await assert.rejects(post(url + '/observations', operator, sample(Date.now())));
  const db = new DatabaseSync(settings.file, { readOnly: true });
  const audit = db.prepare('select actor,entry from journal order by revision').all();
  db.close();
  assert.equal(audit.length, 2);
  assert.equal(audit[0].actor, 'alice');
  assert.match(audit[0].entry, /Private reason/);
  assert.doesNotMatch(readFileSync(settings.snapshot, 'utf8'), /Private reason|alice/);
});

test('manual expiry, monitoring under override, maintenance, signed revision and stale fallback', (t) => {
  const { read, settings, store } = configure(t);
  const view = read(),
    now = Date.now();
  const observe = (dt, changes = {}) => store.write('observer', sample(now + dt, changes), now + dt);
  const command = (input, dt = 0) =>
    store.write('alice', { revision: store.read().revision, reason: 'Private reason', ...input }, now + dt);
  assert.equal(view(now).summary.status, 'unknown');
  observe(0);
  assert.throws(() => observe(0), Invalid);
  assert.throws(() => observe(1, { billing: 'fake' }), Invalid);
  const first = readFileSync(settings.snapshot);
  command({ action: 'override', status: 'major_outage', until: now + 50 });
  observe(2, { database: 'partial_outage' });
  assert.equal(view(now + 3).summary.status, 'major_outage');
  assert.equal(view(now + 50).summary.status, 'partial_outage');
  assert.equal(view(now + 50).history[0].completed, 14);
  const window = command({
    action: 'schedule',
    components: ['billing'],
    title: 'Updates',
    start: now,
    end: now + 5000,
  });
  observe(55, { billing: 'operational', authentication: 'unknown' });
  assert.equal(view(now + 55).summary.status, 'maintenance');
  assert.equal(view(now + 55).history[0].missing, 1);
  assert.equal(view(now + 55).history[0].adjusted_completed, 19);
  observe(60, { api: 'major_outage' });
  assert.equal(view(now + 60).summary.status, 'major_outage');
  command({ action: 'cancel', id: window.id }, 61);
  observe(65);
  const latest = view(now + 65);
  assert.equal(latest.summary.status, 'operational');
  assert.ok(latest.incidents.items.every((i) => i.resolved_at));
  writeFileSync(settings.snapshot, first);
  assert.equal(view(now + 80).revision, latest.revision);
  writeFileSync(settings.snapshot, JSON.stringify({ value: '{"revision":999}', signature: 'invalid' }));
  assert.equal(read()(now + 90).summary.status, 'unknown');
  const stale = view(now + 180065);
  assert.equal(stale.summary.stale, true);
  assert.equal(stale.summary.status, 'unknown');
  assert.equal(stale.summary.last_observation_at, latest.summary.last_observation_at);
  assert.ok(stale.components.items.every((c) => c.status === 'unknown'));
});

test('alert delivery survives failed sends and watcher detects lost and restored feeds independently', async (t) => {
  const { store, settings } = configure(t);
  const messages = [];
  let fail = true;
  const now = Date.now();
  const sink = await listen(
    t,
    createServer(async (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/alerts') {
        assert.equal(req.headers.authorization, 'Bearer ' + operator);
        if (fail) {
          res.writeHead(503);
          return res.end();
        }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        messages.push(JSON.parse(Buffer.concat(chunks).toString()));
        return res.end('{}');
      }
      res.end(
        JSON.stringify({ data: { summary: { last_observation_at: new Date(now).toISOString(), stale: false } } }),
      );
    }),
  );
  const deliver = (body) => post(sink + '/alerts', operator, body);
  store.write('observer', sample(now, { api: 'major_outage' }), now);
  await assert.rejects(store.flush(deliver));
  fail = false;
  const resumed = journal(settings);
  await resumed.flush(deliver);
  resumed.close();
  await store.flush(deliver);
  const watch = heartbeat(sink, deliver);
  await watch(now);
  await watch(now + 180000);
  await watch(now + 210000);
  await watch(now);
  assert.deepEqual(
    messages.map((m) => m.status),
    ['major_outage', 'stale', 'restored'],
  );
});

test('probes never follow redirects or use arbitrary insecure origins', async (t) => {
  let redirected = false;
  const sink = await listen(
    t,
    createServer((req, res) => {
      redirected = true;
      res.end();
    }),
  );
  const api = await listen(
    t,
    createServer((req, res) => {
      res.writeHead(302, { location: sink });
      res.end();
    }),
  );
  const options = {
    api,
    token: observer,
    sink: null,
    marketing: 'http://127.0.0.1:1',
    v1: 'http://127.0.0.1:2',
  };
  await assert.rejects(observe({ ...options, api: 'http://untrusted.invalid' }));
  const { checks } = await observe(options);
  assert.equal(checks.api, 'unknown');
  assert.deepEqual(Object.keys(checks).sort(), ['api', 'authentication', 'billing', 'database', 'ingestion', 'marketing', 'v1']);
  assert.equal(redirected, false);
});
