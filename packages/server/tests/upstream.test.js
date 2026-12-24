import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { databaseFetch, quotaFetch } from '../src/config/upstream.js';

test('quota checks reuse a connection and an interrupted EVAL is never replayed', async t => {
  const sockets = new Set();
  let calls = 0;
  const server = createServer((req, res) => {
    calls++;
    sockets.add(req.socket);
    req.resume();
    if (calls >= 3) return req.socket.destroy();
    res.end('ok');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = 'http://127.0.0.1:' + server.address().port;
  const check = () => quotaFetch(url, { method: 'POST', body: 'EVAL' });
  assert.equal(await (await check()).text(), 'ok');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(await (await check()).text(), 'ok');
  assert.equal(sockets.size, 1);
  await assert.rejects(check());
  assert.equal(calls, 3);
});

test('the database transport recovers a disconnected read and retains its query', async t => {
  let attempts = 0;
  const server = createServer((req, res) => {
    if (++attempts === 1) return req.socket.destroy();
    res.end(req.url);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const path = '/rest/v1/page_views?select=id&limit=1';
  const response = await databaseFetch('http://127.0.0.1:' + server.address().port + path, { method: 'GET' });
  assert.equal(await response.text(), path);
  assert.equal(attempts, 2);
});

test('only first-attempt database reads recover immediately from a dropped connection', async () => {
  for (const options of [{ method: 'GET' }, { method: 'HEAD' }, { method: 'PATCH' }, { method: 'POST' },
    { method: 'GET', headers: { 'X-Retry-Count': '1' } }, { method: 'GET', signal: AbortSignal.abort() }]) {
    let calls = 0;
    const run = () => databaseFetch('https://example.invalid', options, async () => {
      if (++calls === 1) throw new Error('closed', { cause: { code: 'UND_ERR_SOCKET' } });
      return new Response('current');
    });
    if (options.signal || options.headers || ['PATCH', 'POST'].includes(options.method)) {
      await assert.rejects(run);
      assert.equal(calls, 1);
    } else {
      assert.equal(await (await run()).text(), 'current');
      assert.equal(calls, 2);
    }
  }
  const denied = new Response('', { status: 429 });
  assert.equal(await databaseFetch('https://example.invalid', { method: 'GET' }, async () => denied), denied);
});
