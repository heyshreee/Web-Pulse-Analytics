import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLIC_TARGETS,
  DIAGNOSTIC_TARGETS,
  LIMITS,
  deriveIstDate,
  probeAllTargets,
  probeWithRetries,
  validateInvocationBody,
  verifyInvocationAuth,
} from '../../supabase/functions/platform-daily-monitor/core.ts';
import { handleDailyMonitorRequest } from '../../supabase/functions/platform-daily-monitor/index.ts';

const VALID_TOKEN = 'A'.repeat(40);

function healthyFixture(url) {
  if (url === 'https://api.webpulseanalytics.tech/health') {
    return Response.json({ status: 'ok', uptime: 100 });
  }
  if (url === 'https://cdn.webpulseanalytics.tech/tracker.js') {
    return new Response('window.tracker = function(){};', {
      headers: { 'content-type': 'application/javascript; charset=utf-8' },
    });
  }
  const titleMap = {
    'www.webpulseanalytics.tech': 'WebPulse Analytics - Understand your traffic, not your users',
    'www.docs.webpulseanalytics.tech': 'WebPulse Analytics - Understand your traffic, not your users',
    'app.webpulseanalytics.tech': 'WebPulse — Real-time web analytics',
    'beta.webpulseanalytics.tech': 'WebPulse (Beta) — Real-time web analytics',
  };
  return new Response(`<title>${titleMap[new URL(url).hostname]}</title><div id="root"></div>`, {
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
}

test('target registry uses canonical URLs and avoids bare docs redirect', () => {
  assert.equal(PUBLIC_TARGETS.length, 6);
  assert.equal(DIAGNOSTIC_TARGETS.length, 2);
  const docs = PUBLIC_TARGETS.find((t) => t.id === 'docs');
  assert.equal(docs.url, 'https://www.docs.webpulseanalytics.tech/');
  assert.equal(deriveIstDate('2026-12-31T18:29:59Z'), '2026-12-31');
  assert.equal(deriveIstDate('2026-12-31T18:30:00Z'), '2027-01-01');
});

test('auth verification and user-supplied URL rejection', () => {
  assert.equal(verifyInvocationAuth(`Bearer ${VALID_TOKEN}`, VALID_TOKEN), true);
  assert.equal(verifyInvocationAuth(`Bearer ${'B'.repeat(40)}`, VALID_TOKEN), false);
  assert.equal(verifyInvocationAuth(null, VALID_TOKEN), false);
  assert.equal(verifyInvocationAuth(`Bearer ${VALID_TOKEN}`, 'short'), false);

  assert.equal(validateInvocationBody(null).ok, true);
  assert.equal(validateInvocationBody({ scheduledAt: '2026-12-31T18:30:00Z', dryRun: true }).ok, true);
  assert.equal(validateInvocationBody({ url: 'https://evil.example/' }).ok, false);
  assert.equal(validateInvocationBody({ targets: ['https://evil.example/'] }).ok, false);
  assert.equal(validateInvocationBody(['bad']).ok, false);
  assert.equal(validateInvocationBody({ scheduledAt: '2026-12-31T18:30:00+05:30' }).ok, false);
});

test('expected content, redirects, bad TLS, byte cap and concurrency limit <= 4', async () => {
  let active = 0;
  let maxActive = 0;
  const results = await probeAllTargets(PUBLIC_TARGETS, {
    retryDelayMs: 0,
    concurrency: 10, // must be clamped to LIMITS.concurrency (4)
    fetcher: async (url, init) => {
      assert.equal(init.redirect, 'manual');
      assert.equal(init.credentials, 'omit');
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 15));
      active -= 1;
      return healthyFixture(url);
    },
  });
  assert.ok(maxActive <= LIMITS.concurrency, `maxActive=${maxActive} exceeded ${LIMITS.concurrency}`);
  assert.equal(results.length, 6);
  assert.ok(results.every((r) => r.outcome === 'operational' && r.attemptCount === 1));

  // Redirect rejected as failed
  const apiTarget = PUBLIC_TARGETS.find((t) => t.id === 'api');
  const redir = await probeWithRetries(apiTarget, {
    retryDelayMs: 0,
    fetcher: async () => new Response(null, { status: 302, headers: { location: 'https://other.example/' } }),
  });
  assert.equal(redir.outcome, 'failed');
  assert.equal(redir.reasonCode, 'redirect');
  assert.equal(redir.attemptCount, 3);

  // Bad TLS classified as failed/tls
  const tls = await probeWithRetries(apiTarget, {
    retryDelayMs: 0,
    fetcher: async () => {
      throw new TypeError('TLS certificate has expired');
    },
  });
  assert.equal(tls.outcome, 'failed');
  assert.equal(tls.reasonCode, 'tls');
  assert.equal(tls.attemptCount, 3);

  // Oversize body classified as unknown (observer fault), no retries
  const big = await probeWithRetries(apiTarget, {
    retryDelayMs: 0,
    fetcher: async () => new Response('x'.repeat(20_000), { headers: { 'content-type': 'application/json' } }),
  });
  assert.equal(big.outcome, 'unknown');
  assert.equal(big.reasonCode, 'oversize');
  assert.equal(big.attemptCount, 1);

  // Sanitized output never includes raw body
  const rawHtml = await probeWithRetries(PUBLIC_TARGETS[0], {
    retryDelayMs: 0,
    fetcher: async () => new Response('<title>Wrong</title>secret-marker', { headers: { 'content-type': 'text/html' } }),
  });
  assert.equal(rawHtml.outcome, 'failed');
  assert.equal(rawHtml.reasonCode, 'content_mismatch');
  assert.doesNotMatch(JSON.stringify(rawHtml), /secret-marker/);
});

test('two retries passing on attempt three, confirmed failure and observer fault', async () => {
  const apiTarget = PUBLIC_TARGETS.find((t) => t.id === 'api');
  let tries = 0;
  const thirdPass = await probeWithRetries(apiTarget, {
    retryDelayMs: 0,
    fetcher: async () => {
      tries += 1;
      if (tries < 3) return new Response('err', { status: 503 });
      return Response.json({ status: 'ok' });
    },
  });
  assert.equal(thirdPass.outcome, 'operational');
  assert.equal(thirdPass.attemptCount, 3);

  // Timeout on all 3 attempts -> confirmed failure
  const timedOut = await probeWithRetries(apiTarget, {
    retryDelayMs: 0,
    fetcher: async () => {
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      throw err;
    },
  });
  assert.equal(timedOut.outcome, 'failed');
  assert.equal(timedOut.reasonCode, 'timeout');
  assert.equal(timedOut.attemptCount, 3);

  // Unexpected runtime exception -> observer_fault (unknown), no false failure
  const fault = await probeWithRetries(apiTarget, {
    retryDelayMs: 0,
    fetcher: async () => {
      throw new Error('local sandbox fault');
    },
  });
  assert.equal(fault.outcome, 'unknown');
  assert.equal(fault.reasonCode, 'observer_fault');
  assert.equal(fault.attemptCount, 1);

  // Missing diagnostic token -> unknown (never leaks or calls network)
  const diag = await probeWithRetries(DIAGNOSTIC_TARGETS[0], {
    retryDelayMs: 0,
    fetcher: async () => {
      throw new Error('must not be called');
    },
  });
  assert.equal(diag.outcome, 'unknown');
  assert.equal(diag.reasonCode, 'observer_fault');
});

test('Edge Function handler defaults to disabled, enforces auth, and rejects user URLs', async () => {
  const makeEnv = (map) => ({ get: (k) => map[k] });
  const req = (method, body, auth) =>
    new Request('https://example.supabase.co/functions/v1/platform-daily-monitor', {
      method,
      headers: {
        'content-type': 'application/json',
        ...(auth ? { authorization: auth } : {}),
      },
      ...(method === 'POST' && body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  // Wrong method -> 405
  assert.equal((await handleDailyMonitorRequest(req('GET'), makeEnv({}))).status, 405);
  // Disabled by default -> 503
  assert.equal((await handleDailyMonitorRequest(req('POST', {}), makeEnv({}))).status, 503);
  const envOn = makeEnv({ WP_DAILY_MONITOR_ENABLED: 'true', WP_DAILY_INVOKE_TOKEN: VALID_TOKEN });
  // Missing / wrong auth -> 403
  assert.equal((await handleDailyMonitorRequest(req('POST', {}), envOn)).status, 403);
  assert.equal(
    (await handleDailyMonitorRequest(req('POST', {}, `Bearer ${'Z'.repeat(40)}`), envOn)).status,
    403,
  );
  // User-supplied URL -> 400
  const badUrl = await handleDailyMonitorRequest(
    req('POST', { url: 'https://attacker.invalid/' }, `Bearer ${VALID_TOKEN}`),
    envOn,
  );
  assert.equal(badUrl.status, 400);
});
