import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

import {
  DEFAULT_API_BASE_URL,
  TRACKER_SDK_VERSION,
  TrackerValidationError,
  assertValidApiBaseUrl,
  assertValidTrackingId,
  buildTrackerBundle,
  getTrackerBundleSync,
  isValidApiBaseUrl,
  isValidTrackingId,
  renderTrackerScript,
  validateApiBaseUrl,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST_INDEX_MJS = resolve(__dirname, '../dist/index.mjs');

test('renderTrackerScript rejects XSS and invalid tracking IDs', () => {
  const xssPayloads = [
    '";alert(1);//',
    '</script><script>alert(1)</script>',
    'trk_123";window.pwned=1;//',
    'trk_123\u2028alert(1)',
    'trk_123\u2029alert(1)',
    'trk_123,id.eq.1',
    'javascript:alert(1)',
    '   ',
    'invalid_id',
    123,
  ];

  for (const badId of xssPayloads) {
    assert.throws(
      () => renderTrackerScript({ trackingId: badId, apiBaseUrl: DEFAULT_API_BASE_URL }),
      (err) => err instanceof TrackerValidationError && err.code === 'INVALID_TRACKING_ID',
      `Expected renderTrackerScript to reject trackingId: ${String(badId)}`
    );
  }

  assert.throws(() => assertValidTrackingId(''), /non-empty string/);
});

test('renderTrackerScript enforces strict http:// or https:// origin validation on apiBaseUrl', () => {
  const badUrls = [
    '',
    '   ',
    null,
    'javascript:alert(1)',
    'data:text/javascript,alert(1)',
    'ftp://api.webpulseanalytics.tech/api/v1',
    'file:///etc/passwd',
    '//evil.example.com/api/v1',
    'https://user:pass@api.webpulseanalytics.tech/api/v1',
    'https://api.webpulseanalytics.tech/api/v1?foo=bar',
    'https://api.webpulseanalytics.tech/api/v1#hash',
    'https://api.webpulseanalytics.tech/api";alert(1)//',
    'https://api.webpulseanalytics.tech/api\nbreak',
    'not-a-url',
  ];

  for (const badUrl of badUrls) {
    assert.equal(isValidApiBaseUrl(badUrl), false, `Expected invalid apiBaseUrl: ${String(badUrl)}`);
    assert.throws(
      () => renderTrackerScript({ trackingId: 'trk_719084467c49', apiBaseUrl: badUrl }),
      (err) => err instanceof TrackerValidationError && err.code === 'INVALID_API_BASE_URL',
      `Expected renderTrackerScript to reject apiBaseUrl: ${String(badUrl)}`
    );
  }

  // Allowed origin enforcement
  assert.equal(
    validateApiBaseUrl('https://evil.example.com/api/v1', {
      allowedOrigins: ['https://api.webpulseanalytics.tech'],
    }).valid,
    false
  );

  assert.throws(
    () =>
      renderTrackerScript({
        trackingId: 'trk_719084467c49',
        apiBaseUrl: 'https://evil.example.com/api/v1',
        allowedOrigins: ['https://api.webpulseanalytics.tech'],
      }),
    (err) => err instanceof TrackerValidationError && err.code === 'INVALID_API_BASE_URL'
  );

  assert.equal(
    assertValidApiBaseUrl('https://api.webpulseanalytics.tech/api/v1/', {
      allowedOrigins: ['https://api.webpulseanalytics.tech/'],
    }),
    'https://api.webpulseanalytics.tech/api/v1'
  );
});

test('renderTrackerScript injects trackingId and apiBaseUrl safely via JSON.stringify and executes cleanly', () => {
  const apiBaseUrl = 'http://127.0.0.1:41234/api/v1';
  const script = renderTrackerScript({
    trackingId: 'trk_719084467c49',
    apiBaseUrl,
  });

  assert.ok(script.includes(JSON.stringify('trk_719084467c49')));
  assert.ok(script.includes(JSON.stringify(apiBaseUrl)));
  assert.ok(!script.includes('</script>'));

  const fetchCalls = [];
  const win = {
    location: { href: 'https://customer.example.com/home' },
    crypto: { randomUUID: () => '11111111-1111-4111-8111-111111111111' },
  };
  const ctx = vm.createContext({
    window: win,
    document: { title: 'Home', referrer: '', currentScript: null },
    navigator: { userAgent: 'TestAgent', sendBeacon: () => true },
    Blob,
    console,
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts });
      return { ok: true, status: 200 };
    },
  });

  vm.runInContext(script, ctx);
  assert.equal(win.__WEBPULSE_BOOTSTRAP__, undefined, 'Bootstrap config must not leak onto window');
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, `${apiBaseUrl}/track/events`);
  assert.equal(fetchCalls[0].opts.headers['x-api-key'], 'trk_719084467c49');
  assert.equal(JSON.parse(fetchCalls[0].opts.body).tracking_id, 'trk_719084467c49');

  // Generic script (omitted trackingId) supports pre-init queue
  const genericScript = renderTrackerScript({ apiBaseUrl });
  const qCalls = [];
  const qWin = {
    location: { href: 'https://customer.example.com/' },
    crypto: { randomUUID: () => '22222222-2222-4222-8222-222222222222' },
  };
  qWin.tracker = (...args) => {
    qWin.tracker.q = qWin.tracker.q || [];
    qWin.tracker.q.push(args);
  };
  qWin.tracker('init', 'trk_generic_q');
  qWin.tracker('track', 'page_view');

  vm.runInContext(
    genericScript,
    vm.createContext({
      window: qWin,
      document: { title: 'Generic', referrer: '', currentScript: null },
      navigator: { userAgent: 'TestAgent', sendBeacon: () => true },
      Blob,
      console,
      fetch: async (url, opts) => {
        qCalls.push({ url, opts });
        return { ok: true, status: 200 };
      },
    })
  );
  assert.equal(qCalls.length, 1);
  assert.equal(qCalls[0].url, `${apiBaseUrl}/track/events`);
  assert.equal(qCalls[0].opts.headers['x-api-key'], 'trk_generic_q');
});

test('dist/index.mjs built ESM helper matches src/index.js contract', async () => {
  assert.equal(existsSync(DIST_INDEX_MJS), true, 'dist/index.mjs must exist after build');
  const distPkg = await import(pathToFileURL(DIST_INDEX_MJS).href);

  assert.equal(distPkg.TRACKER_SDK_VERSION, TRACKER_SDK_VERSION);
  assert.equal(isValidTrackingId('trk_abc_123'), true);
  assert.equal(distPkg.isValidTrackingId('trk_abc_123'), true);
  assert.equal(distPkg.isValidTrackingId('<script>'), false);

  const builtScript = distPkg.renderTrackerScript({
    trackingId: 'auto',
    apiBaseUrl: 'https://api.webpulseanalytics.tech/api/v1',
  });
  assert.ok(builtScript.includes('"auto"'));
  assert.ok(getTrackerBundleSync({ minified: false }).includes('installTracker'));
});

test('buildTrackerBundle builds unminified and minified bundles and validates inputs', async () => {
  const res = await buildTrackerBundle({
    write: false,
    trackingId: 'trk_bundle_1',
    apiBaseUrl: 'https://api.webpulseanalytics.tech/api/v1',
  });

  assert.equal(res.version, TRACKER_SDK_VERSION);
  assert.ok(res.unminifiedCode.length > res.minifiedCode.length);
  assert.ok(res.minifiedCode.includes('trk_bundle_1'));

  await assert.rejects(
    () => buildTrackerBundle({ write: false, trackingId: 'bad<script>' }),
    (err) => err instanceof TrackerValidationError && err.code === 'INVALID_TRACKING_ID'
  );
});

test('renderTrackerScript works in unbuilt source fallback mode (no dist/) and minimal VM without URL global', async (t) => {
  const tempPkg = mkdtempSync(resolve(tmpdir(), 'webpulse-tracker-src-'));
  t.after(() => rmSync(tempPkg, { recursive: true, force: true }));
  cpSync(resolve(__dirname, '../src'), resolve(tempPkg, 'src'), { recursive: true });

  const unbuiltMod = await import(pathToFileURL(resolve(tempPkg, 'src/index.js')).href);
  const script = unbuiltMod.renderTrackerScript({
    apiBaseUrl: 'http://127.0.0.1:49000/api/v1',
  });

  const fetchCalls = [];
  const win = {
    location: { href: 'https://portfolio.example.com/projects' },
    crypto: { randomUUID: () => '33333333-3333-4333-8333-333333333333' },
  };
  // Intentionally omit URL from vm context to mirror minimal Node vm environments
  vm.runInContext(
    script,
    vm.createContext({
      window: win,
      document: {
        title: 'Projects',
        referrer: '',
        currentScript: { getAttribute: (name) => (name === 'data-site' ? 'auto' : null) },
      },
      navigator: { userAgent: 'Mozilla/5.0 MinimalVM', sendBeacon: () => true },
      Blob,
      console,
      fetch: async (url, opts) => {
        fetchCalls.push({ url, opts });
        return { ok: true, status: 200 };
      },
    })
  );

  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, 'http://127.0.0.1:49000/api/v1/track/events');
  assert.equal(fetchCalls[0].opts.headers['x-api-key'], 'auto');
  assert.equal(JSON.parse(fetchCalls[0].opts.body).tracking_id, 'auto');
});
