import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { gateway } from '../src/server.js';
import { render } from '../src/render.js';

test('markup stays inert and uptime is weighted by check counts across UTC days', () => {
  const stamp = Date.now();
  const day = (offset) => new Date(stamp - offset * 86400000).toISOString().slice(0, 10);
  const html = render(
    {
      summary: { name: '𝐎rbit "><img src=x>', status: 'unknown', color: 'url(private)' },
      components: { items: [{ id: 'one', name: 'A & B', status: 'unknown' }] },
      maintenance: { items: [] },
      incidents: {
        items: [
          {
            title: 'Maintenance',
            component_ids: ['one'],
            state: 'investigating',
            severity: 'minor',
            updates: [{ message: '<script>not markup</script>', internal_note: 'operator detail' }],
          },
        ],
      },
      history: [
        { date: day(0), successes: 9, completed: 9, adjusted_successes: 9, adjusted_completed: 9 },
        { date: day(1), successes: 0, completed: 1, adjusted_successes: 0, adjusted_completed: 0 },
      ],
    },
    'https://status.example.test/p/orbit',
  );
  assert.match(html, /&lt;script&gt;not markup/);
  assert.match(html, /A &amp; B/);
  assert.ok(html.includes(encodeURIComponent('>𝐎</text>')));
  assert.doesNotMatch(html, /<img src=x>|operator detail|url\(private\)|class="platform"|mark\.png/);
  assert.match(html, /Raw uptime<\/small><strong>90\.00%/);
  assert.match(html, /Adjusted uptime<\/small><strong>100\.00%/);
});
async function start(t, limit = 90) {
  const requests = [];
  const state = { code: 200 };
  const api = createServer((req, res) => {
    requests.push(req);
    res.writeHead(state.code, {
      'Content-Type': 'application/json',
      'Set-Cookie': 'do-not-forward=x',
      Location: '/other',
    });
    res.end(
      JSON.stringify({
        success: true,
        data: {
          summary: { slug: 'orbit', name: 'Orbit', status: 'unknown' },
          history: [],
          components: { items: [] },
          maintenance: { items: [] },
          incidents: { items: [] },
        },
      }),
    );
  });
  const listen = async (s) => {
    s.listen(0, '127.0.0.1');
    await once(s, 'listening');
    return 'http://127.0.0.1:' + s.address().port;
  };
  const upstream = await listen(api);
  const tmp = createServer();
  const site = await listen(tmp);
  await new Promise((r) => tmp.close(r));
  const web = gateway({ site, api: upstream, limit });
  web.listen(Number(new URL(site).port), '127.0.0.1');
  await once(web, 'listening');
  t.after(() => {
    web.close();
    api.close();
  });
  return { requests, state, site, url: site + '/p/orbit' };
}
test('consent accepts bounded same-origin POSTs only and strips inbound credentials', async (t) => {
  const { requests, site, state } = await start(t);
  const preferences = await fetch(site + '/consent/orbit');
  assert.equal(preferences.status, 200);
  assert.doesNotMatch(await preferences.text(), /orbit/);
  for (const path of ['/consent/one%2Ftwo', '/p/one%2Ftwo', '/p/orbit?components=unexpected']) {
    assert.equal((await fetch(site + path)).status, 404);
  }
  const send = (origin, body = '{}') =>
    fetch(site + '/consent/orbit/subscribe', {
      method: 'POST',
      headers: {
        origin,
        'Content-Type': 'application/json',
        cookie: 'token=private',
        Authorization: 'Bearer private',
        'X-Forwarded-For': 'forged',
      },
      body,
    });
  assert.equal((await send('https://foreign.invalid')).status, 403);
  assert.equal((await send(site, 'x'.repeat(1025))).status, 400);
  assert.equal(requests.length, 0);
  state.code = 202;
  const response = await send(site);
  assert.equal(response.status, 202);
  assert.equal(response.headers.has('set-cookie'), false);
  assert.equal(await response.text(), '');
  assert.equal(requests[0].url, '/api/v1/public/status/orbit/subscribe');
  for (const key of ['origin', 'cookie', 'authorization']) assert.equal(requests[0].headers[key], undefined);
  assert.equal(requests[0].headers['x-forwarded-for'], '127.0.0.1');
});
test('fixed upstream, peer throttle identity, credential and response header isolation', async (t) => {
  const { requests, site, url } = await start(t);
  const result = await fetch(url, {
    headers: {
      Cookie: 'dummy=x',
      Authorization: 'Bearer dummy',
      Origin: site,
      'X-Forwarded-For': 'spoof',
      'X-Other': 'x',
    },
  });
  assert.equal(result.status, 200);
  assert.equal(requests[0].url, '/api/v1/public/status/orbit/site');
  const h = requests[0].headers;
  assert.equal(h['x-forwarded-for'], '127.0.0.1');
  assert.equal(h['x-requested-with'], 'XMLHttpRequest');
  for (const name of ['cookie', 'authorization', 'x-other', 'origin']) assert.equal(h[name], undefined);
  assert.equal(result.headers.has('set-cookie'), false);
  assert.equal(result.headers.has('location'), false);
  assert.match(result.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal((await fetch(url, { headers: { Origin: 'https://foreign.test' } })).status, 403);
  assert.equal((await fetch(url, { method: 'POST' })).status, 405);
  for (const path of ['?url=https://foreign.test', '?incidents=bad', '/private', '%2f..'])
    assert.equal((await fetch(url + path)).status, 404);
  assert.equal(requests.length, 1);
  assert.throws(() => gateway({ site, api: 'https://user:pass@foreign.test' }));
});
test('withdrawal and outages fail closed even with a cached ETag', async (t) => {
  const { requests, state, url } = await start(t);
  const first = await fetch(url);
  assert.equal(first.status, 200);
  const tag = first.headers.get('etag');
  assert.ok(tag);
  for (const [code, expected] of [
    [200, 304],
    [404, 404],
    [302, 503],
    [500, 503],
    [429, 429],
  ]) {
    state.code = code;
    const res = await fetch(url, { headers: { 'If-None-Match': tag } });
    assert.equal(res.status, expected);
    assert.doesNotMatch(await res.text(), /Orbit/i);
  }
  assert.equal(requests.length, 6);
});
test('rate limiting cannot be evaded by changing forwarded headers', async (t) => {
  const { requests, url } = await start(t, 1);
  await fetch(url);
  assert.equal((await fetch(url, { headers: { 'X-Forwarded-For': 'other' } })).status, 429);
  assert.equal(requests.length, 1);
});

test('platform reports prioritize incidents, disclose stale readings and preserve signed history', () => {
  const stamp = '2026-12-22T08:30:00Z';
  const data = {
    summary: { name: 'WebPulse', status: 'partial_outage', last_observation_at: stamp },
    components: { items: [{ id: 'api', name: 'API & data', status: 'partial_outage', last_observation_at: stamp }] },
    incidents: { items: [
      { component_ids: ['api'], title: 'Latest <notice>', started_at: stamp },
      { component_ids: [], title: 'Earlier report', started_at: stamp, resolved_at: stamp },
    ] },
    maintenance: { items: [] },
    history: [],
  };
  const page = () => render(data, 'https://status.example.test/', true);
  const html = page();
  assert.match(html, /class="jump" href="#active"[\s\S]*id="active"/);
  assert.match(html, /Partial outage[\s\S]*Latest &lt;notice&gt;[\s\S]*Current status[\s\S]*API &amp; data/);
  assert.match(html, /History range[\s\S]*Incident history[\s\S]*Earlier report[\s\S]*Maintenance/);
  assert.doesNotMatch(html, /All systems operational|api\.webpulseanalytics\.tech\/health/);
  data.summary = { ...data.summary, status: 'operational', stale: true };
  data.components.items[0].status = 'unknown';
  assert.match(page(), /Status unknown[\s\S]*08:30 UTC[\s\S]*Stale observations/);
  assert.doesNotMatch(page(), /All systems operational/);
});
