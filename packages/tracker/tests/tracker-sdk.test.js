import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import {
  CDN_TRACKER_URL,
  DEFAULT_API_BASE_URL,
  TRACKER_SDK_VERSION,
  isValidTrackingId,
  renderTrackerScript,
  validateTrackingId,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST_TRACKER_PATH = resolve(__dirname, '../dist/tracker.js');
const DIST_TRACKER_MIN_PATH = resolve(__dirname, '../dist/tracker.min.js');

function createBrowserEnv(overrides = {}) {
  const fetchCalls = [];
  const beaconCalls = [];
  const warnings = [];
  const listeners = new Map();

  const windowObj = {
    location: { href: overrides.href || 'https://portfolio.example.com/' },
    crypto: overrides.crypto !== undefined
      ? overrides.crypto
      : {
          randomUUID: (() => {
            let seq = 0;
            return () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
          })(),
        },
    history: overrides.history !== undefined
      ? overrides.history
      : {
          pushState(_state, _title, url) {
            if (typeof url === 'string' && url) {
              windowObj.location.href = new URL(url, windowObj.location.href).href;
            }
          },
          replaceState(_state, _title, url) {
            if (typeof url === 'string' && url) {
              windowObj.location.href = new URL(url, windowObj.location.href).href;
            }
          },
        },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type) {
      for (const fn of listeners.get(type) || []) {
        fn();
      }
    },
    ...overrides.windowExtras,
  };

  if (overrides.preInit) {
    overrides.preInit(windowObj);
  }

  const documentObj = {
    title: overrides.title ?? 'Portfolio Home',
    referrer: overrides.referrer ?? 'https://google.com',
    currentScript: overrides.currentScript ?? null,
  };

  const navigatorObj = {
    userAgent: overrides.userAgent ?? 'Mozilla/5.0 WebPulseTest',
    sendBeacon: overrides.sendBeacon !== undefined
      ? overrides.sendBeacon
      : (url, data) => {
          beaconCalls.push({ url, data });
          return true;
        },
  };

  const consoleObj = {
    warn: (...args) => warnings.push(args.join(' ')),
    error: (...args) => warnings.push(args.join(' ')),
    log: () => {},
  };

  const fetchImpl = overrides.fetch !== undefined
    ? overrides.fetch
    : async (url, opts) => {
        fetchCalls.push({ url, opts });
        return { ok: true, status: 200 };
      };

  const contextGlobals = {
    window: windowObj,
    document: documentObj,
    navigator: navigatorObj,
    console: consoleObj,
    URL,
    Date: overrides.Date || Date,
    Math,
    Object,
    Array,
    JSON,
    String,
    RegExp,
    WeakSet,
    ...(overrides.Blob !== undefined ? { Blob: overrides.Blob } : { Blob }),
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  };

  const context = vm.createContext(contextGlobals);

  return {
    context,
    window: windowObj,
    document: documentObj,
    navigator: navigatorObj,
    fetchCalls,
    beaconCalls,
    warnings,
    run(code) {
      return vm.runInContext(code, context);
    },
  };
}

function makeScriptTag(attrs = {}, src = '') {
  return {
    src,
    getAttribute(name) {
      if (name === 'src' && src) return src;
      return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
    },
  };
}

test('1. SDK init: manual init, data-site, data-api, CDN path, and script URL inference', () => {
  const unminCode = readFileSync(DIST_TRACKER_PATH, 'utf8');
  const minCode = readFileSync(DIST_TRACKER_MIN_PATH, 'utf8');

  // 1a. Manual init via unminified IIFE
  const envA = createBrowserEnv();
  envA.run(unminCode);
  assert.equal(typeof envA.window.tracker, 'function');
  assert.equal(envA.window.tracker.version, TRACKER_SDK_VERSION);
  assert.equal(envA.fetchCalls.length, 0, 'Generic load without data-site must wait for explicit track');

  assert.equal(envA.window.tracker('init', 'trk_719084467c49'), true);
  assert.equal(envA.window.tracker('track', 'page_view'), true);
  assert.equal(envA.fetchCalls.length, 1);
  assert.equal(envA.fetchCalls[0].url, `${DEFAULT_API_BASE_URL}/track/events`);

  // 1b. CDN script tag with data-site="auto" and custom data-api using minified bundle
  const envB = createBrowserEnv({
    href: 'https://customer.example.com/pricing',
    currentScript: makeScriptTag(
      { 'data-site': 'auto', 'data-api': 'https://collector.example.com/api/v1' },
      CDN_TRACKER_URL
    ),
  });
  envB.run(minCode);
  assert.equal(envB.fetchCalls.length, 1);
  assert.equal(envB.fetchCalls[0].url, 'https://collector.example.com/api/v1/track/events');
  assert.equal(envB.fetchCalls[0].opts.headers['x-api-key'], 'auto');
  assert.equal(JSON.parse(envB.fetchCalls[0].opts.body).tracking_id, 'auto');

  // 1c. Legacy /api/track/:siteId/script.js path inference
  const envC = createBrowserEnv({
    currentScript: makeScriptTag({}, 'https://legacy.example.com/api/track/trk_legacy_12/script.js'),
  });
  envC.run(minCode);
  assert.equal(envC.fetchCalls.length, 1);
  assert.equal(envC.fetchCalls[0].url, 'https://legacy.example.com/api/track/events');
  assert.equal(envC.fetchCalls[0].opts.headers['x-api-key'], 'trk_legacy_12');

  // 1d. CDN script with data-site="trk_..." defaults to api.webpulseanalytics.tech
  const envD = createBrowserEnv({
    currentScript: makeScriptTag({ 'data-site': 'trk_cdn_site_1' }, CDN_TRACKER_URL),
  });
  envD.run(minCode);
  assert.equal(envD.fetchCalls.length, 1);
  assert.equal(envD.fetchCalls[0].url, `${DEFAULT_API_BASE_URL}/track/events`);
});

test('2. Site ID validation: accepts trk_, UUID, auto, wpk_ and rejects invalid/malicious IDs', () => {
  const validIds = [
    'trk_719084467c49',
    'trk_secondary_99',
    'auto',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    '123E4567-E89B-12D3-A456-426614174000',
    'wpk_test_secret_1234567890abcdef1234567890',
  ];
  for (const id of validIds) {
    assert.equal(isValidTrackingId(id), true, `Expected valid tracking ID: ${id}`);
    assert.equal(validateTrackingId(id).valid, true);
  }

  const invalidIds = [
    '',
    '   ',
    null,
    undefined,
    12345,
    'trk_',
    'wpk_',
    'invalid_site',
    'AUTO',
    'trk_abc;alert(1)',
    'trk_abc"bar',
    'trk_abc<script>',
    'trk_abc,id.eq.1',
    'trk_abc space',
    'trk_abc\nnewline',
    '../etc/passwd',
  ];
  for (const id of invalidIds) {
    assert.equal(isValidTrackingId(id), false, `Expected invalid tracking ID: ${String(id)}`);
  }

  // Runtime rejection inside browser SDK
  const env = createBrowserEnv({
    currentScript: makeScriptTag({ 'data-site': 'trk_bad";alert(1)//' }),
  });
  env.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  assert.equal(env.fetchCalls.length, 0, 'Invalid data-site must not initialize or send events');
  assert.equal(env.window.tracker('init', '<script>alert(1)</script>'), false);
  assert.equal(env.window.tracker('init', 'not-valid'), false);
  assert.equal(env.window.tracker('track', 'page_view'), false);
  assert.equal(env.fetchCalls.length, 0);
});

test('3. Event payload structure & circular-safe serialization', () => {
  const env = createBrowserEnv({
    href: 'https://portfolio.example.com/projects?ref=gh',
    title: 'Projects Page',
    referrer: 'https://github.com/',
    userAgent: 'Mozilla/5.0 CustomAgent',
  });
  env.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  env.window.tracker('init', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

  const shared = { nested: true };
  const circular = { label: 'node', a: shared, b: shared };
  circular.self = circular;

  const ok = env.window.tracker('track', 'page_view', {
    campaign: 'launch',
    tracking_id: 'evil_override',
    type: 'evil_type',
    metaNode: circular,
  });
  assert.equal(ok, true);
  assert.equal(env.fetchCalls.length, 1);

  const payload = JSON.parse(env.fetchCalls[0].opts.body);
  assert.equal(payload.event, 'page_view');
  assert.equal(payload.type, 'pageview');
  assert.equal(payload.tracking_id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.match(payload.event_id, /^[0-9a-f-]{36}$/i);
  assert.equal(payload.url, 'https://portfolio.example.com/projects?ref=gh');
  assert.equal(payload.title, 'Projects Page');
  assert.equal(payload.referrer, 'https://github.com/');
  assert.equal(payload.userAgent, 'Mozilla/5.0 CustomAgent');
  assert.equal(typeof payload.timestamp, 'number');
  assert.equal(payload.campaign, 'launch');
  assert.deepEqual(payload.metaNode, {
    label: 'node',
    a: { nested: true },
    b: { nested: true },
    self: '[Circular]',
  });

  // Legacy /:siteId endpoint also includes pageUrl
  const legacyEnv = createBrowserEnv({
    currentScript: makeScriptTag({
      'data-site': 'trk_legacy_99',
      'data-api': 'https://api.example.com/api/track/trk_legacy_99',
    }),
  });
  legacyEnv.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  assert.equal(legacyEnv.fetchCalls.length, 1);
  assert.equal(legacyEnv.fetchCalls[0].url, 'https://api.example.com/api/track/trk_legacy_99');
  const legacyBody = JSON.parse(legacyEnv.fetchCalls[0].opts.body);
  assert.equal(legacyBody.pageUrl, legacyBody.url);
});

test('4. Page-view collection: initial load, pageview alias, pushState, replaceState, and popstate', () => {
  let fakeTime = 1_700_000_000_000;
  class FakeDate extends Date {
    static now() {
      return fakeTime;
    }
  }

  const env = createBrowserEnv({
    Date: FakeDate,
    href: 'https://app.example.com/',
    currentScript: makeScriptTag({ 'data-site': 'trk_spa_1234' }),
  });
  env.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  assert.equal(env.fetchCalls.length, 1);
  assert.equal(JSON.parse(env.fetchCalls[0].opts.body).url, 'https://app.example.com/');

  // pushState to new route triggers page_view
  env.window.history.pushState({}, '', '/pricing');
  assert.equal(env.fetchCalls.length, 2);
  assert.equal(JSON.parse(env.fetchCalls[1].opts.body).url, 'https://app.example.com/pricing');

  // replaceState with SAME URL must NOT emit duplicate pageview
  env.window.history.replaceState({ updated: true }, '', '/pricing');
  assert.equal(env.fetchCalls.length, 2);

  // replaceState to NEW URL emits pageview
  env.window.history.replaceState({}, '', '/docs');
  assert.equal(env.fetchCalls.length, 3);
  assert.equal(JSON.parse(env.fetchCalls[2].opts.body).url, 'https://app.example.com/docs');

  // popstate navigation emits pageview
  env.window.location.href = 'https://app.example.com/features';
  env.window.dispatchEvent('popstate');
  assert.equal(env.fetchCalls.length, 4);
  assert.equal(JSON.parse(env.fetchCalls[3].opts.body).url, 'https://app.example.com/features');

  // explicit 'pageview' alias also works after moving to another URL
  env.window.location.href = 'https://app.example.com/blog';
  env.window.tracker('track', 'pageview');
  assert.equal(env.fetchCalls.length, 5);
  assert.equal(JSON.parse(env.fetchCalls[4].opts.body).type, 'pageview');
});

test('5. Custom events: sends type="event" with merged properties and does not over-deduplicate', () => {
  const env = createBrowserEnv();
  env.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  env.window.tracker('init', 'trk_events_123');

  env.window.tracker('track', 'cta_clicked', { plan: 'pro', slot: 'hero' });
  env.window.tracker('track', 'cta_clicked', { plan: 'max', slot: 'footer' });

  assert.equal(env.fetchCalls.length, 2);
  const first = JSON.parse(env.fetchCalls[0].opts.body);
  const second = JSON.parse(env.fetchCalls[1].opts.body);
  assert.equal(first.event, 'cta_clicked');
  assert.equal(first.type, 'event');
  assert.equal(first.plan, 'pro');
  assert.equal(first.slot, 'hero');
  assert.equal(second.plan, 'max');
  assert.equal(second.slot, 'footer');
});

test('6. Fetch fallback to sendBeacon on rejection, synchronous throw, and missing fetch', async () => {
  // 6a. Rejected fetch falls back to sendBeacon
  const envReject = createBrowserEnv({
    fetch: async () => {
      throw new Error('Network down');
    },
    currentScript: makeScriptTag({ 'data-site': 'trk_fallback_1' }),
  });
  envReject.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(envReject.beaconCalls.length, 1);
  assert.equal(envReject.beaconCalls[0].url, `${DEFAULT_API_BASE_URL}/track/events`);

  // 6b. Synchronous throw in fetch falls back to sendBeacon
  const envSyncThrow = createBrowserEnv({
    fetch: () => {
      throw new TypeError('Failed to execute fetch');
    },
    currentScript: makeScriptTag({ 'data-site': 'trk_fallback_2' }),
  });
  envSyncThrow.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  assert.equal(envSyncThrow.beaconCalls.length, 1);

  // 6c. Missing fetch uses sendBeacon directly
  const envNoFetch = createBrowserEnv({
    fetch: null,
    currentScript: makeScriptTag({ 'data-site': 'trk_fallback_3' }),
  });
  envNoFetch.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  assert.equal(envNoFetch.beaconCalls.length, 1);
});

test('7. sendBeacon behavior: Blob application/json payload and unload safety', async () => {
  const env = createBrowserEnv({
    currentScript: makeScriptTag({ 'data-site': 'trk_beacon_1' }),
  });
  env.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  assert.equal(env.fetchCalls.length, 1);
  assert.equal(env.beaconCalls.length, 0);

  // Simulate pagehide unload -> prefers sendBeacon for unload safety
  env.window.dispatchEvent('pagehide');
  env.window.tracker('track', 'exit_click', { button: 'close' });
  assert.equal(env.fetchCalls.length, 1, 'During unload, sendBeacon should be used instead of fetch');
  assert.equal(env.beaconCalls.length, 1);

  const sentBlob = env.beaconCalls[0].data;
  assert.ok(sentBlob instanceof Blob);
  assert.equal(sentBlob.type, 'application/json');
  const parsed = JSON.parse(await sentBlob.text());
  assert.equal(parsed.event, 'exit_click');
  assert.equal(parsed.tracking_id, 'trk_beacon_1');
});

test('8. Content-Type compatibility: JSON fetch, Blob application/json, and text/plain sendBeacon fallback', async (t) => {
  // Verify fallback to text/plain string when Blob is unavailable or Blob beacon returns false
  const envNoBlob = createBrowserEnv({
    fetch: null,
    Blob: null,
    currentScript: makeScriptTag({ 'data-site': 'trk_ctype_1' }),
  });
  envNoBlob.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  assert.equal(envNoBlob.beaconCalls.length, 1);
  assert.equal(typeof envNoBlob.beaconCalls[0].data, 'string');
  assert.equal(JSON.parse(envNoBlob.beaconCalls[0].data).tracking_id, 'trk_ctype_1');

  const beaconAttempts = [];
  const envBlobRejected = createBrowserEnv({
    fetch: null,
    sendBeacon: (url, data) => {
      beaconAttempts.push({ url, data, isString: typeof data === 'string' });
      return typeof data === 'string';
    },
    currentScript: makeScriptTag({ 'data-site': 'trk_ctype_2' }),
  });
  envBlobRejected.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  assert.equal(beaconAttempts.length, 2);
  assert.equal(beaconAttempts[0].isString, false);
  assert.equal(beaconAttempts[1].isString, true);

  // Real HTTP server test proving both application/json and text/plain payloads parse identically
  const received = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      received.push({
        contentType: req.headers['content-type'],
        apiKeyHeader: req.headers['x-api-key'],
        body: JSON.parse(raw),
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true }));
    });
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => server.close());
  const { port } = server.address();
  const baseApi = `http://127.0.0.1:${port}/api/v1`;

  const script = renderTrackerScript({ trackingId: 'trk_http_compat', apiBaseUrl: baseApi });
  const envRealFetch = createBrowserEnv({
    fetch,
    windowExtras: {},
  });
  envRealFetch.run(script);
  await new Promise((resolveWait) => setTimeout(resolveWait, 30));

  // Also test text/plain sendBeacon payload against the same endpoint
  const beaconText = JSON.stringify({
    event: 'custom_beacon',
    tracking_id: 'trk_http_compat',
    url: 'https://portfolio.example.com/',
  });
  const textRes = await fetch(`${baseApi}/track/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: beaconText,
  });
  assert.equal(textRes.status, 200);
  assert.equal(received.length, 2);
  assert.match(received[0].contentType, /application\/json/);
  assert.equal(received[0].apiKeyHeader, 'trk_http_compat');
  assert.match(received[1].contentType, /text\/plain/);
  assert.equal(received[1].body.tracking_id, 'trk_http_compat');
});

test('9. Origin and network error handling: never throws or retries in a loop', async () => {
  // 9a. 403 ORIGIN_NOT_ALLOWED does NOT retry with sendBeacon or loop
  const env403 = createBrowserEnv({
    fetch: async (url, opts) => {
      env403.fetchCalls.push({ url, opts });
      return { ok: false, status: 403 };
    },
    currentScript: makeScriptTag({ 'data-site': 'trk_origin_err' }),
  });
  env403.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(env403.fetchCalls.length, 1);
  assert.equal(env403.beaconCalls.length, 0);
  assert.ok(env403.warnings.some((w) => w.includes('403')));

  // 9b. Both fetch and sendBeacon throwing must not throw uncaught exceptions
  const envTotalFail = createBrowserEnv({
    fetch: async () => {
      throw new Error('Offline');
    },
    sendBeacon: () => {
      throw new Error('Beacon blocked');
    },
    currentScript: makeScriptTag({
      'data-site': 'trk_fail_safe',
      'data-api': 'javascript:alert(1)',
    }),
  });
  assert.doesNotThrow(() => envTotalFail.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8')));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(envTotalFail.warnings.some((w) => w.includes('invalid data-api')));

  // 9c. Re-entrancy guard prevents infinite recursion if fetch synchronously calls tracker
  let recursiveFetchCalls = 0;
  const envRecursive = createBrowserEnv({
    fetch: () => {
      recursiveFetchCalls += 1;
      envRecursive.window.tracker('track', 'reentrant_event');
      return Promise.resolve({ ok: true, status: 200 });
    },
  });
  envRecursive.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  envRecursive.window.tracker('init', 'trk_loop_guard');
  envRecursive.window.tracker('track', 'outer_event');
  assert.equal(recursiveFetchCalls, 1, 'Synchronous re-entrant tracker calls must be blocked');
});

test('10. Duplicate event prevention: rapid identical pageviews, double-init, and duplicate event_id', () => {
  let fakeTime = 1_700_000_000_000;
  class FakeDate extends Date {
    static now() {
      return fakeTime;
    }
  }

  const env = createBrowserEnv({
    Date: FakeDate,
    href: 'https://portfolio.example.com/',
    currentScript: makeScriptTag({ 'data-site': 'trk_dedupe_1' }),
  });

  const minCode = readFileSync(DIST_TRACKER_MIN_PATH, 'utf8');
  env.run(minCode);
  assert.equal(env.fetchCalls.length, 1);

  // Rapid duplicate page_view on same URL within dedupe window is ignored
  env.window.tracker('track', 'page_view');
  assert.equal(env.fetchCalls.length, 1);

  // Loading script a second time must NOT double-init or re-send page_view or double-wrap pushState
  const pushStateBefore = env.window.history.pushState;
  env.run(minCode);
  assert.equal(env.window.history.pushState, pushStateBefore);
  assert.equal(env.fetchCalls.length, 1);

  // Navigating to a new URL immediately IS emitted
  env.window.history.pushState({}, '', '/about');
  assert.equal(env.fetchCalls.length, 2);

  // Duplicate manual page_view right after pushState (e.g. React useEffect) is deduplicated
  env.window.tracker('track', 'page_view');
  assert.equal(env.fetchCalls.length, 2);

  // Advancing past dedupe window allows re-tracking same URL
  fakeTime += 1500;
  env.window.tracker('track', 'page_view');
  assert.equal(env.fetchCalls.length, 3);

  // Duplicate explicit event_id is deduplicated
  assert.equal(env.window.tracker('track', 'checkout_click', { event_id: 'fixed-evt-1' }), true);
  assert.equal(env.window.tracker('track', 'checkout_click', { event_id: 'fixed-evt-1' }), false);
  assert.equal(env.fetchCalls.length, 4);
});

test('11. window.tracker.q pre-init queue replay: supports Array items, Arguments objects, and error isolation', () => {
  const env = createBrowserEnv({
    preInit(win) {
      win.tracker = function () {
        win.tracker.q = win.tracker.q || [];
        win.tracker.q.push(arguments);
      };
      // Mix of Arguments objects and direct Array items
      win.tracker('init', '<bad-site-id>');
      win.tracker('init', 'trk_queue_ok');
      win.tracker('track', 'page_view');
      win.tracker.q.push(['track', 'signup_clicked', { source: 'hero' }]);
    },
  });

  env.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
  assert.equal(env.fetchCalls.length, 2);

  const first = JSON.parse(env.fetchCalls[0].opts.body);
  const second = JSON.parse(env.fetchCalls[1].opts.body);
  assert.equal(first.tracking_id, 'trk_queue_ok');
  assert.equal(first.event, 'page_view');
  assert.equal(first.type, 'pageview');
  assert.equal(second.tracking_id, 'trk_queue_ok');
  assert.equal(second.event, 'signup_clicked');
  assert.equal(second.type, 'event');
  assert.equal(second.source, 'hero');
});

test('12. Browser bundle isolation: zero React, Supabase, or Node-only dependencies in dist/tracker*.js', () => {
  for (const filePath of [DIST_TRACKER_PATH, DIST_TRACKER_MIN_PATH]) {
    const bundle = readFileSync(filePath, 'utf8');
    assert.doesNotMatch(bundle, /\bfrom\s+['"]react['"]/);
    assert.doesNotMatch(bundle, /@supabase\/supabase-js/);
    assert.doesNotMatch(bundle, /\brequire\(['"]node:/);
    assert.doesNotMatch(bundle, /\bprocess\.env\b/);
    assert.doesNotMatch(bundle, /\bBuffer\b/);
  }
});

test('HTTP retries respect Retry-After, preserve identity and stop at two retries', async () => {
  for (const status of [429, 503, 403]) {
    const pending = [];
    const bodies = [];
    const env = createBrowserEnv({
      windowExtras: { setTimeout(fn, ms) { pending.push({ fn, ms }); } },
      fetch: async (_, options) => {
        bodies.push(options.body);
        return { ok: false, status, headers: { get: () => '4' } };
      }
    });
    env.run(readFileSync(DIST_TRACKER_PATH, 'utf8'));
    env.window.tracker('init', 'trk_719084467c49');
    env.window.tracker('track', 'page_view');
    await new Promise(resolve => setImmediate(resolve));
    for (let i = 0; i < 2 && status !== 403; i++) {
      const timer = pending.shift();
      assert.equal(timer.ms, 4000);
      timer.fn();
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.equal(pending.length, 0);
    assert.equal(bodies.length, status === 403 ? 1 : 3);
    assert.equal(new Set(bodies).size, 1);
  }
});

test('offline queue caps retained events, expires stale data and respects consent withdrawal', () => {
  let now = 100000;
  const env = createBrowserEnv({ Date: class extends Date { static now() { return now; } } });
  env.navigator.onLine = false;
  env.run(readFileSync(DIST_TRACKER_PATH, 'utf8'));
  const track = env.window.tracker;
  track('init', 'trk_719084467c49');
  const online = () => {
    env.navigator.onLine = true;
    env.window.dispatchEvent('online');
    env.navigator.onLine = false;
  };
  track('track', 'stale');
  now += 61000;
  online();
  assert.equal(env.fetchCalls.length, 0);
  track('track', 'pending');
  track('consent', false);
  assert.equal(track('track', 'blocked'), false);
  track('consent', true);
  online();
  assert.equal(env.fetchCalls.length, 0);
  for (let i = 0; i < 23; i++) track('track', 'event', { event_id: 'evt_' + i });
  online();
  assert.equal(env.fetchCalls.length, 20);
  assert.equal(JSON.parse(env.fetchCalls[0].opts.body).event_id, 'evt_3');
});

test('standalone tracker keeps events on the script host unless explicitly configured', () => {
  for (const host of ['assets.example.test', 'cdn.webpulseanalytics.tech.example.test']) {
    for (const api of ['', 'invalid', 'https://collector.example.test/api/v1']) {
      const env = createBrowserEnv({
        currentScript: makeScriptTag({ 'data-site': 'auto', 'data-api': api }, 'https://' + host + '/tracker.js?v=1'),
      });
      env.run(readFileSync(DIST_TRACKER_MIN_PATH, 'utf8'));
      const expected = api.startsWith('https:') ? api : 'https://' + host + '/api/v1';
      assert.deepEqual(env.fetchCalls.map(call => call.url), [expected + '/track/events']);
    }
  }
});
