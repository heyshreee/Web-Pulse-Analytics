import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyHistoryReader } from '../src/daily-history.js';

const ORIGIN = 'https://example.supabase.co';
const KEY = 'read-token-fixture';

test('daily history caches reads, sanitizes output, and falls back gracefully on failure', async () => {
  let now = 1000;
  let calls = 0;
  let mode = 'ok';
  const read = dailyHistoryReader({
    origin: ORIGIN,
    apiKey: KEY,
    clock: () => now,
    ttlMs: 60_000,
    fetcher: async (url, init) => {
      calls += 1;
      assert.equal(init.redirect, 'error');
      assert.equal(init.credentials, 'omit');
      assert.equal(url, `${ORIGIN}/rest/v1/rpc/platform_daily_history`);
      if (mode === 'fail') return new Response('err', { status: 503 });
      if (mode === 'big') return new Response('x'.repeat(300_000), { headers: { 'content-type': 'application/json' } });
      return Response.json({
        enabled: true,
        window_days: 90,
        window_start: '2026-10-03',
        window_end: '2026-12-31',
        last_checked_at: '2026-12-31T18:30:05Z',
        next_scheduled_at: '2027-01-01T18:30:00Z',
        internal_secret: 'must-strip',
        services: [
          { id: 'v2', name: 'Beta dashboard', days: [{ status: 'failed' }] },
          {
            id: 'api',
            name: 'API',
            raw_passed: 9,
            raw_completed: 10,
            raw_rate: 90,
            adjusted_passed: 9,
            adjusted_completed: 10,
            adjusted_rate: 90,
            due_days: 12,
            coverage_completed: 10,
            coverage_rate: 83.33,
            gaps: 2,
            earlier_unobserved: 78,
            secret_field: 'nope',
            days: [{ date: '2026-12-31', status: 'operational', maintenance: false, observed_at: '2026-12-31T18:30:05Z', latency_ms: 88, reason_code: 'ok', body: 'raw' }],
          },
        ],
      });
    },
  });

  const first = await read();
  const cached = await read();
  assert.equal(calls, 1);
  assert.equal(first, cached);
  assert.equal(first.available, true);
  assert.deepEqual(first.services.map(service => service.id), ['api']);
  assert.equal(first.stale, false);
  assert.doesNotMatch(JSON.stringify(first), /must-strip|nope|"body"/);

  // DB failure after a good read returns stale fallback, preserving previous data
  now += 61_000;
  mode = 'fail';
  const stale = await read();
  assert.equal(calls, 2);
  assert.equal(stale.available, false);
  assert.equal(stale.stale, true);
  assert.equal(stale.services[0].raw_rate, 90);

  // Oversize response fails safely
  const cold = dailyHistoryReader({
    origin: ORIGIN,
    apiKey: KEY,
    fetcher: async () => new Response('x'.repeat(300_000), { headers: { 'content-type': 'application/json' } }),
  });
  const bad = await cold();
  assert.equal(bad.available, false);
  assert.equal(bad.stale, false);
  assert.deepEqual(bad.services, []);
});

test('daily history reader returns null when disabled/unconfigured and rejects non-HTTPS remote origins', () => {
  assert.equal(dailyHistoryReader({}), null);
  assert.throws(() => dailyHistoryReader({ origin: 'http://remote.example.com', apiKey: KEY }));
});

test('gateway history uses its own read credential and requires a project key', async () => {
  assert.equal(dailyHistoryReader({ origin: ORIGIN, apiKey: KEY, gateway: true }), null);
  const read = dailyHistoryReader({
    origin: ORIGIN, apiKey: KEY, anonKey: 'anon', gateway: true,
    fetcher: async (url, init) => {
      assert.equal(url, ORIGIN + '/rest/v1/rpc/platform_daily_gateway');
      assert.equal(init.headers.apikey, 'anon');
      assert.equal(init.headers['x-wp-daily-key'], KEY);
      assert.equal(init.headers.Authorization, undefined);
      assert.deepEqual(JSON.parse(init.body), { p_action: 'history', p_args: {} });
      return Response.json({ services: [] });
    },
  });
  assert.equal((await read()).available, true);
});
