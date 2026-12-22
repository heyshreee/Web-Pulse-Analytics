import assert from 'node:assert/strict';
import { createServer } from 'node:https';
import { connect } from 'node:net';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { diagnose, rendered } from '../packages/status-worker/src/diagnostics/check.js';
import { probe } from '../packages/status-worker/src/probe.js';
const dir = mkdtempSync(join(tmpdir(), 'wp-browser-check-'));
let server,
  hits = 0;
try {
  const bin = process.platform === 'win32' ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl';
  execFileSync(
    bin,
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=check.test',
      '-addext',
      'subjectAltName=DNS:check.test',
      '-keyout',
      'key.pem',
      '-out',
      'cert.pem',
    ],
    { stdio: 'ignore', windowsHide: true, cwd: dir },
  );
  const cert = readFileSync(join(dir, 'cert.pem'));
  server = createServer({ cert, key: readFileSync(join(dir, 'key.pem')) }, (req, res) => {
    hits++;
    if (req.url === '/stalled') return;
    if (req.url === '/redirect') return res.writeHead(302, { location: '/' }).end();
    res
      .writeHead(200, { 'content-type': 'text/html' })
      .end(
        '<main>Service ready</main><span hidden>hidden</span><script>document.body.textContent="failed"</script><img src="https://127.0.0.1:' +
          server.address().port +
          '/unexpected">',
      );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const challenge = crypto.randomUUID();
  const network = {
    ca: cert,
    resolver: {
      resolveTxt: async () => [['webpulse-status=' + challenge]],
      resolve4: async () => ['1.1.1.1'],
      resolve6: async () => [],
      cancel() {},
    },
    dial: () => {
      const socket = connect(server.address().port, '127.0.0.1');
      Object.defineProperty(socket, 'remoteAddress', { value: '1.1.1.1' });
      return socket;
    },
  };
  const run = (contains, path = '') =>
    diagnose({ kind: 'browser', contains, url: 'https://check.test/' + path, challenge }, network);
  assert.deepEqual(await run('Service ready'), { state: 'up', reason: 'ok' });
  assert.equal((await run('hidden')).reason, 'mismatch');
  assert.equal((await run('ready', 'redirect')).state, 'down');
  assert.equal((await rendered('text', 'text', AbortSignal.abort())).outcome, 'worker');
  const timeout = await probe(
    { url: 'https://check.test/stalled', challenge, timeout: 500, expected: 200 },
    new AbortController().signal,
    async () => true,
    network.resolver,
    network.dial,
    undefined,
    cert,
    { kind: 'browser', inspect: () => assert.fail('incomplete document') },
  );
  assert.equal(timeout.outcome, 'timeout');
  assert.equal(hits, 4);
  console.log(
    'Verified TLS, visible text, script isolation, blocked subresources, redirect and cancellation passed.',
  );
} finally {
  server?.close();
  rmSync(dir, { recursive: true, force: true });
}
