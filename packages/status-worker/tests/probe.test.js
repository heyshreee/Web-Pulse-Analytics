import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createServer as https } from 'node:https';
import { connect } from 'node:net';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { permitted, probe, secure, readHttp } from '../src/probe.js';
import { execute } from '../src/isolation.js';
import { databaseConfig } from '../src/main.js';
import { sendWebhook, signed, verifyWebhook } from '../src/delivery/webhook.js';
import { DatabaseSync } from 'node:sqlite';
import { diagnose } from '../src/diagnostics/check.js';

const job = { url: 'http://service.test/check', challenge: crypto.randomUUID(), expected: 204, timeout: 2000 };
const pin = '1.1.1.1';
const dns = {
  resolveTxt: async (name) =>
    name === '_webpulse-status.service.test' ? [['webpulse-status=', job.challenge]] : [],
  resolve4: async () => [pin],
  resolve6: async () => [],
  cancel() {},
};
const signal = new AbortController().signal;
const allow = async () => true;
async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return () => connect(server.address().port, '127.0.0.1');
}

test('restricted child rejects credentials before contacting DNS or the parent', async () => {
  const result = await execute(
    null,
    { ...job, url: 'https://user:secret@service.test/' },
    AbortSignal.timeout(4000),
  );
  assert.deepEqual(result, { outcome: 'blocked' });
  assert.throws(() => databaseConfig('postgres://worker:pass@db.test/db?sslmode=disable'));
  assert.equal(databaseConfig('postgres://worker:pass@db.test/db').ssl.rejectUnauthorized, true);
});

test('deny unsafe address families, mixed responses, missing proof, rebinding and revoked authority', async () => {
  for (const addr of [pin, '2606:4700:4700::1111']) assert.ok(permitted(addr));
  const forbidden = [
    '127.0.0.1',
    '0.0.0.0',
    '10.1.2.3',
    '172.20.1.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.100.100.200',
    '168.63.129.16',
    '192.0.2.1',
    '198.18.0.1',
    '203.0.113.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    'fc00::1',
    'fe80::1',
    '::ffff:1.1.1.1',
    '::ffff:127.0.0.1',
    '2001:db8::1',
    '2002::1',
    '3fff::1',
    '64:ff9b::1',
    'not-an-ip',
  ];
  let calls = 0;
  const noDial = () => {
    calls++;
    throw Error();
  };
  for (const addr of forbidden) {
    assert.equal(permitted(addr), false, addr);
    assert.equal(
      (await probe(job, signal, allow, { ...dns, resolve6: async () => [addr] }, noDial)).outcome,
      'blocked',
    );
  }
  for (const url of [
    'http://127.1/',
    'http://[::1]/',
    'file:///x',
    'http://service.test:9000/',
    'http://service.test/?secret',
    'https://service.test/#fragment',
    'https://service.test/\r\nX:1',
  ]) {
    assert.equal((await probe({ ...job, url }, signal, allow, dns, noDial)).outcome, 'blocked');
  }
  assert.equal(
    (await probe(job, signal, allow, { ...dns, resolveTxt: async () => [['different']] }, noDial)).outcome,
    'unverified',
  );
  const answers = [[pin], ['127.0.0.1']];
  const changing = { ...dns, resolve4: async () => answers.shift() };
  assert.equal((await probe(job, signal, async () => false, changing, noDial)).outcome, 'worker');
  assert.equal((await probe(job, signal, allow, changing, noDial)).outcome, 'blocked');
  assert.equal(calls, 0);
});

test('peer mismatch prevents HTTP, pin preserves Host, redirects never followed, bounded results', async (t) => {
  const requests = [];
  const local = await listen(
    t,
    createServer((req, res) => {
      requests.push([req.method, req.headers.host, req.url, req.headers.authorization, req.headers.cookie]);
      if (req.url === '/slow') return;
      if (req.url === '/large') return res.end(Buffer.alloc(65537));
      if (req.url === '/redirect') return res.writeHead(302, { Location: 'http://127.0.0.1/' }).end('secret');
      res.writeHead(204).end();
    }),
  );
  assert.equal((await probe(job, signal, allow, dns, local)).outcome, 'blocked');
  assert.equal(requests.length, 0);
  const pins = [];
  // Simulate a public peer at the TCP boundary. The transport always connects to loopback.
  const dial = (options) => {
    pins.push([options.host, options.port]);
    const socket = local();
    Object.defineProperty(socket, 'remoteAddress', { value: pin });
    return socket;
  };
  for (const [path, outcome, code] of [
    ['check', 'ok', 204],
    ['redirect', 'unexpected_code', 302],
    ['large', 'oversize', 200],
    ['slow', 'timeout', undefined],
  ]) {
    const result = await probe(
      { ...job, url: 'http://service.test/' + path, timeout: path === 'slow' ? 250 : 2000 },
      signal,
      allow,
      dns,
      dial,
    );
    assert.equal(result.outcome, outcome);
    assert.equal(result.code, code);
    assert.ok(result.latency >= 0);
    assert.doesNotMatch(JSON.stringify(result), /secret|service|127\.0/);
    assert.deepEqual(requests.at(-1), ['GET', 'service.test', '/' + path, undefined, undefined]);
    assert.deepEqual(pins.at(-1), [pin, 80]);
  }
  assert.equal(requests.length, 4);
  assert.equal(
    (
      await probe(job, signal, allow, dns, () => {
        throw Error('private address');
      })
    ).outcome,
    'connection',
  );
});

test('connection refusal is sanitized and a lost TXT proof prevents the next dial', async () => {
  const temporary = createServer();
  temporary.listen(0, '127.0.0.1');
  await once(temporary, 'listening');
  const { port } = temporary.address();
  await new Promise((resolve) => temporary.close(resolve));
  let dials = 0;
  const dial = () => {
    dials++;
    return connect(port, '127.0.0.1');
  };
  const result = await probe(job, signal, allow, dns, dial);
  assert.equal(result.outcome, 'connection');
  assert.deepEqual(Object.keys(result).sort(), ['latency', 'outcome']);
  const missing = {
    ...dns,
    resolveTxt: async () => {
      throw Object.assign(Error(), { code: 'ENODATA' });
    },
  };
  assert.equal((await probe(job, signal, allow, missing, dial)).outcome, 'unverified');
  assert.equal(dials, 1);
});

test('HTTPS requires a trusted chain and the original DNS name', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'wp-cert-'));
  let received;
  t.after(() => {
    received?.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const openssl = process.platform === 'win32' ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl';
  execFileSync(
    openssl,
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=service.test',
      '-addext',
      'subjectAltName=DNS:service.test',
      '-keyout',
      'key.pem',
      '-out',
      'cert.pem',
    ],
    { cwd: dir, windowsHide: true, stdio: 'ignore' },
  );
  const cert = readFileSync(join(dir, 'cert.pem'));
  const secret = 'f'.repeat(64);
  const event = {
    id: crypto.randomUUID(),
    generation: job.challenge,
    kind: 'opened',
    page: 'Demo',
    slug: 'demo',
    body: { title: 'Incident' },
  };
  received = new DatabaseSync(join(dir, 'events.db'));
  received.exec('create table inbox(id text primary key,payload text)');
  const accept = (id, data) =>
    received.prepare('insert or ignore into inbox values (?,?)').run(id, JSON.stringify(data)).changes === 1;
  const packet = signed(event, secret);
  assert.equal(await verifyWebhook({ ...packet, body: Buffer.from('tampered') }, secret, accept), false);
  assert.equal(await verifyWebhook(packet, '1'.repeat(64), accept), false);
  assert.equal(await verifyWebhook(signed(event, secret, Date.now() - 301000), secret, accept), false);
  let hits = 0;
  const receiver = await listen(
    t,
    https({ cert, key: readFileSync(join(dir, 'key.pem')) }, async (req, res) => {
      hits++;
      assert.equal(req.method, 'POST');
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const accepted = await verifyWebhook({ body: Buffer.concat(chunks), headers: req.headers }, secret, accept);
      res.writeHead(accepted ? 204 : 409).end();
    }),
  );
  const network = {
    authorize: allow,
    resolver: dns,
    ca: cert,
    dial: () => {
      const socket = receiver();
      Object.defineProperty(socket, 'remoteAddress', { value: pin });
      return socket;
    },
  };
  const recipient = { address: 'https://service.test/hook', secret };
  const diagnostic = { url: recipient.address, challenge: job.challenge };
  const check = (kind, extra = {}) => diagnose({ ...diagnostic, kind, ...extra }, network);
  assert.equal((await check('tcp')).state, 'up');
  assert.equal((await check('certificate', { minimumDays: 2 })).reason, 'expiring');
  assert.equal((await check('certificate', { minimumDays: 0 })).state, 'up');
  assert.equal((await check('dns', { address: pin })).state, 'up');
  assert.equal((await check('dns', { address: '8.8.8.8' })).reason, 'mismatch');
  for (const override of [{ resolve6: async () => ['::1'] }, { resolveTxt: async () => [] }]) {
    const result = await diagnose(
      { ...diagnostic, kind: 'tcp' },
      { resolver: { ...dns, ...override }, dial: () => assert.fail('unsafe dial') },
    );
    assert.equal(result.state, 'gap');
  }
  let checks = 0;
  assert.equal(
    await sendWebhook(event, recipient, { ...network, authorize: async () => ++checks === 1 }),
    'uncertain',
  );
  assert.equal(checks, 2);
  assert.equal(hits, 0);
  assert.equal(await sendWebhook(event, recipient, network), 'accepted');
  assert.equal(await sendWebhook(event, recipient, network), 'rejected');
  assert.equal(received.prepare('select count(*) n from inbox').get().n, 1);
  for (const modified of [{ resolve6: async () => ['::1'] }, { resolveTxt: async () => [] }]) {
    assert.equal(
      await sendWebhook(event, recipient, { ...network, resolver: { ...dns, ...modified } }),
      'rejected',
    );
  }
  assert.equal(await sendWebhook(event, { ...recipient, address: 'http://service.test/' }, network), 'rejected');
  assert.equal(hits, 2);
  const local = await listen(
    t,
    https({ cert, key: readFileSync(join(dir, 'key.pem')) }, (req, res) => res.writeHead(204).end()),
  );
  const attempted = [];
  const untrusted = await probe({ ...job, url: 'https://service.test/check' }, signal, allow, dns, (options) => {
    attempted.push([options.host, options.port]);
    const stream = local();
    Object.defineProperty(stream, 'remoteAddress', { value: pin });
    return stream;
  });
  assert.equal(untrusted.outcome, 'tls');
  assert.deepEqual(attempted, [[pin, 443]]);
  for (const [name, ca, code] of [
    ['service.test', undefined, 'DEPTH_ZERO_SELF_SIGNED_CERT'],
    ['wrong.test', cert, 'ERR_TLS_CERT_ALTNAME_INVALID'],
  ]) {
    const s = local();
    await once(s, 'connect');
    await assert.rejects(secure(s, name, signal, ca), { code });
  }
  const socket = local();
  await once(socket, 'connect');
  const stream = await secure(socket, 'service.test', signal, cert);
  assert.equal(stream.authorized, true);
  assert.deepEqual(await readHttp(stream, new URL('https://service.test/check'), 204, signal), {
    outcome: 'ok',
    code: 204,
  });
  stream.destroy();
});
