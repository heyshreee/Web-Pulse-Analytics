import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { publicChecks } from '../src/public-checks.js';

function fixture(url) {
  if (url.endsWith('/health')) return Response.json({ status: 'ok', private: 'sensitive' });
  const title = {
    'www.webpulseanalytics.tech': 'WebPulse Analytics - Understand your traffic, not your users',
    'app.webpulseanalytics.tech': 'WebPulse — Real-time web analytics',
    'beta.webpulseanalytics.tech': 'WebPulse (Beta) — Real-time web analytics',
  }[new URL(url).hostname];
  return new Response('<title>' + title + '</title><div id="root"></div>');
}

test('public observations coalesce and expire, fail closed and never follow redirects', async () => {
  let now = 100;
  let calls = 0;
  const read = publicChecks(async (url, init) => {
    calls++;
    assert.equal(init.redirect, 'manual');
    assert.equal(init.credentials, 'omit');
    if (now > 120000) return new Response('z'.repeat(65537));
    if (now > 60000 && url.endsWith('/health')) return new Response(null, { status: 302 });
    return fixture(url);
  }, () => now);
  const [a,b] = await Promise.all([read(), read()]);
  assert.equal(a, b);
  assert.equal(calls, 4);
  assert.equal(a.summary.status, 'operational');
  assert.deepEqual(a.history, []);
  assert.doesNotMatch(JSON.stringify(a), /sensitive/);
  now += 60000;
  assert.equal((await read()).summary.status, 'partial_outage');
  now += 60000;
  assert.equal((await read()).summary.status, 'unknown');
  assert.equal(calls, 12);
});

test('Functions serve the public page, data and assets without a listener on import', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => fixture(url));
  const { default: serve } = await import('../api/index.js');
  const server = createServer(serve);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const get = (path, host = 'status.webpulseanalytics.tech') => new Promise((resolve, reject) => {
    request({ hostname: '127.0.0.1', port: server.address().port, path, headers: { host } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ code: res.statusCode, body }));
    }).on('error', reject).end();
  });
  const page = await get('/');
  assert.match(page.body, /On-demand checks/);
  assert.match(page.body, /All checked services operational/);
  assert.match(page.body, /Last checked/);
  assert.equal(page.body.match(/class="component-title"/g).length, 4);
  assert.equal((await get('/network.svg')).code, 200);
  assert.equal((await get('/mark.png')).code, 200);
  assert.doesNotMatch(page.body, /No resolved incidents|No published maintenance|id="history"/);
  assert.equal(JSON.parse((await get('/api/v1/platform/status')).body).data.components.items.length, 4);
  assert.equal((await get('/style.css')).code, 200);
  assert.equal((await get('/', 'other.example')).code, 403);
  assert.equal((await get('/p/hidden')).code, 404);
});
