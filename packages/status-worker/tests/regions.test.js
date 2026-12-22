import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { createServer } from 'node:http';
import {
  configuration,
  sample,
  openJournal,
  record,
  deliver,
  signReport,
  verifyReport,
} from '../src/diagnostics/regions.js';

test('regional majority survives restart and routes idempotent alerts in order', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'wp-diagnostics-'));
  const file = join(dir, 'journal.db');
  let db = openJournal(file);
  const received = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const event = JSON.parse(Buffer.concat(chunks).toString());
    assert.equal(req.headers['idempotency-key'], event.id);
    assert.equal(req.headers.authorization, 'Bearer ' + 'a'.repeat(36));
    received.push({ path: req.url, ...event });
    if (received.length === 1) res.writeHead(429, { 'X-Delivery-Accepted': 'false' });
    else if (received.length === 5) return req.socket.destroy();
    else res.writeHead(202);
    res.end();
  });
  t.after(() => {
    server.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const env = {};
  for (const route of ['CHAT', 'ONCALL']) {
    env['WP_DIAGNOSTIC_' + route + '_ORIGIN'] = origin;
    env['WP_DIAGNOSTIC_' + route + '_TOKEN'] = 'a'.repeat(36);
  }
  const challenge = crypto.randomUUID();
  const config = {
    id: 'orders',
    regions: ['east', 'west', 'south'],
    routes: ['chat', 'oncall'],
    check: { kind: 'dns', challenge, address: '1.1.1.1', url: 'https://shop.test/' },
  };
  assert.throws(() => configuration({ ...config, regions: ['a', 'a', 'b'] }));
  const observe = (region, address) =>
    sample(config, region, {
      resolver: {
        resolveTxt: async () => [['webpulse-status=' + challenge]],
        resolve4: async () => [address],
        resolve6: async () => [],
        cancel() {},
      },
    });
  const a = await observe('east', '8.8.8.8');
  const keys = { east: '1'.repeat(64), west: '2'.repeat(64) };
  const packet = { report: a, signature: signReport(a, keys.east) };
  assert.deepEqual(verifyReport(config, packet, keys), a);
  assert.throws(() => verifyReport(config, { ...packet, report: { ...a, region: 'west' } }, keys));
  assert.throws(() => verifyReport(config, { ...packet, report: { ...a, state: 'up' } }, keys));
  const input = (name, value) => {
    const path = join(dir, name);
    writeFileSync(path, JSON.stringify(value));
    return path;
  };
  const collect = (enabled, packet) =>
    spawnSync(
      process.execPath,
      [
        fileURLToPath(new URL('../src/diagnostics/cli.js', import.meta.url)),
        'collect',
        input('config', config),
        input('report', packet),
      ],
      {
        windowsHide: true,
        encoding: 'utf8',
        env: {
          SystemRoot: process.env.SystemRoot,
          WP_STATUS_DIAGNOSTICS: enabled,
          WP_DIAGNOSTIC_DB: join(dir, 'collector.db'),
          WP_DIAGNOSTIC_KEYS_FILE: input('keys', { ...keys, south: '3'.repeat(64) }),
        },
      },
    );
  assert.equal(collect('false', packet).status, 1);
  assert.equal(collect('true', { ...packet, report: { ...a, state: 'up' } }).status, 1);
  assert.equal(JSON.parse(collect('true', packet).stdout).state, 'gap');
  const west = { ...a, region: 'west' };
  assert.equal(
    JSON.parse(collect('true', { report: west, signature: signReport(west, keys.west) }).stdout).state,
    'down',
  );
  const now = a.slot * 60000;
  const add = (report, at = now) => record(db, config, report, at);
  assert.equal(add(a), 'gap');
  assert.equal(add(a), 'gap');
  assert.equal(add({ ...a, region: 'south', state: 'gap' }), 'gap');
  assert.throws(() => add({ ...a, region: 'unknown' }));
  assert.throws(() => add({ ...a, slot: a.slot - 2 }));
  assert.throws(() => add({ ...a, revision: 'old' }));
  await deliver(db, env, now);
  assert.equal(received.length, 0);
  assert.equal(add({ ...a, region: 'west' }), 'down');
  assert.equal(add(a), 'down');
  await deliver(db, env, now);
  assert.equal(received.length, 2);
  db.close();
  db = openJournal(file);
  const b = { ...(await observe('west', '1.1.1.1')), slot: a.slot + 1 };
  assert.equal(add(b, now + 60000), 'gap');
  assert.equal(add({ ...b, region: 'south' }, now + 60000), 'up');
  assert.throws(() => add(a, now + 60000));
  await deliver(db, env, now + 60000);
  await deliver(db, env, now + 60001);
  await deliver(db, env, now + 120000);
  assert.equal(received.length, 5);
  assert.equal(received.filter((x) => x.id === received[0].id).length, 2);
  assert.deepEqual(
    received.filter((x) => x.path === '/oncall' && x.state === 'up').map((x) => x.action),
    ['resolve'],
  );
  assert.ok(received.some((x) => x.text === 'orders is down'));
  assert.equal(db.prepare("SELECT count(*) n FROM alerts WHERE delivery='review'").get().n, 1);
});
