import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  generateTrackingSnippets,
  getSnippetLanguage,
  getSnippets,
  isSafeApiKey,
  isSecretApiKey,
  isValidHttpOrigin,
  isValidTrackingId,
  mountLocalTracker,
} from '../src/tracking.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');

test('package.json only depends on @webpulse/constants with zero heavy runtime deps', () => {
  const pkg = JSON.parse(readFileSync(resolve(pkgRoot, 'package.json'), 'utf8'));
  assert.deepEqual(Object.keys(pkg.dependencies || {}), ['@webpulse/constants']);
  assert.equal(pkg.devDependencies, undefined);
});

test('isValidTrackingId validates trk_ IDs, UUIDs, auto mode, and rejects XSS/injection', () => {
  assert.equal(isValidTrackingId('trk_719084467c49'), true);
  assert.equal(isValidTrackingId('trk_secondary_99'), true);
  assert.equal(isValidTrackingId('11111111-1111-4111-8111-111111111111'), true);
  assert.equal(isValidTrackingId('auto'), true);
  assert.equal(isValidTrackingId('auto', { allowAuto: false }), false);
  assert.equal(isValidTrackingId('wpk_1234567890abcdef1234567890abcdef'), false);
  assert.equal(isValidTrackingId('wpk_1234567890abcdef1234567890abcdef', { allowApiKey: true }), true);

  assert.equal(isValidTrackingId('trk_abc";alert(1);//'), false);
  assert.equal(isValidTrackingId('</script><script>alert(1)</script>'), false);
  assert.equal(isValidTrackingId('trk_1,id.eq.2'), false);
  assert.equal(isValidTrackingId(' trk_719084467c49 '), false);
  assert.equal(isValidTrackingId(''), false);
  assert.equal(isValidTrackingId(null), false);
  assert.equal(isValidTrackingId(12345), false);
});

test('isSafeApiKey and isSecretApiKey block PostgREST filter injection and invalid keys', () => {
  assert.equal(isSafeApiKey('trk_719084467c49'), true);
  assert.equal(isSafeApiKey('wpk_test_secret_1234567890abcdef'), true);
  assert.equal(isSafeApiKey('11111111-1111-4111-8111-111111111111'), true);
  assert.equal(isSafeApiKey('auto'), true);
  assert.equal(isSafeApiKey('test-v1-track-id'), true);

  assert.equal(isSafeApiKey('trk_1,id.eq.other'), false);
  assert.equal(isSafeApiKey('foo.bar'), false);
  assert.equal(isSafeApiKey('foo(bar)'), false);
  assert.equal(isSafeApiKey('key with spaces'), false);
  assert.equal(isSafeApiKey('key\ninjected'), false);
  assert.equal(isSafeApiKey('ab'), false);
  assert.equal(isSafeApiKey('x'.repeat(129)), false);
  assert.equal(isSafeApiKey(''), false);
  assert.equal(isSafeApiKey(undefined), false);

  assert.equal(isSecretApiKey('wpk_test_secret_1234567890abcdef'), true);
  assert.equal(isSecretApiKey('trk_719084467c49'), false);
  assert.equal(isSecretApiKey('wpk_short'), false);
  assert.equal(isValidHttpOrigin('https://api.webpulseanalytics.tech'), true);
});

test('generateTrackingSnippets preserves legacy getSnippets contract and adds HTML/CDN/API/Next variants', () => {
  assert.equal(getSnippets, generateTrackingSnippets);

  const snippets = generateTrackingSnippets({
    trackingId: 'test-v1-track-id',
    trackingUrl: 'http://localhost:3000/api/v1/track/test-v1-track-id',
    project: { name: 'Test Production Project' },
  });

  assert.ok(snippets.vanilla.includes('test-v1-track-id'));
  assert.ok(snippets.vanilla.includes('http://localhost:3000/api/v1/track/script.js'));
  assert.ok(snippets['vanilla-count'].includes('http://localhost:3000/api/v1/track/test-v1-track-id'));
  assert.ok(snippets.html.includes('data-site="test-v1-track-id"'));
  assert.ok(snippets.html.includes('http://localhost:3000/api/v1/track/script.js'));
  assert.ok(snippets.cdn.includes('https://cdn.webpulseanalytics.tech/tracker.js'));
  assert.ok(snippets.cdn.includes('data-site="test-v1-track-id"'));
  assert.ok(snippets.api.includes('http://localhost:3000/api/v1/track/events'));
  assert.ok(snippets.api.includes('http://localhost:3000/api/v1/analytics/count'));
  assert.ok(snippets.api.includes('"x-api-key": "test-v1-track-id"'));
  assert.ok(snippets.react.includes('test-v1-track-id'));
  assert.ok(snippets.react.includes('data-webpulse-tracker'));
  assert.ok(snippets['react-footer'].includes('Test Production Project'));
  assert.ok(snippets.nextjs.includes("import Script from 'next/script'"));
  assert.ok(snippets.nextjs.includes('test-v1-track-id'));
  assert.ok(snippets['nextjs-pages'].includes("import type { AppProps } from 'next/app'"));
  assert.ok(snippets['nextjs-pages'].includes('test-v1-track-id'));
  assert.ok(snippets.vue.includes('test-v1-track-id'));
  assert.ok(snippets.vue.includes('data-webpulse-tracker'));
  assert.ok(snippets.node.includes('test-v1-track-id'));
  assert.ok(snippets.node.includes('WEBPULSE_API_KEY'));
  assert.ok(snippets.php.includes('test-v1-track-id'));
  assert.ok(snippets.python.includes('test-v1-track-id'));
  assert.ok(snippets.curl.includes('test-v1-track-id'));

  assert.equal(getSnippetLanguage('react'), 'javascript');
  assert.equal(getSnippetLanguage('nextjs'), 'javascript');
  assert.equal(getSnippetLanguage('nextjs-pages'), 'javascript');
  assert.equal(getSnippetLanguage('api'), 'javascript');
  assert.equal(getSnippetLanguage('html'), 'html');
  assert.equal(getSnippetLanguage('cdn'), 'html');
  assert.equal(getSnippetLanguage('python'), 'python');
  assert.equal(getSnippetLanguage('curl'), 'powershell');
  assert.equal(getSnippetLanguage('unknown'), 'html');
});

test('generateTrackingSnippets supports defaults and rejects XSS payloads in trackingId or URLs', () => {
  const defaults = generateTrackingSnippets();
  assert.ok(defaults.cdn.includes('https://cdn.webpulseanalytics.tech/tracker.js'));
  assert.ok(defaults.vanilla.includes('https://api.webpulseanalytics.tech/api/v1/track/script.js'));
  assert.ok(defaults.vanilla.includes('trk_your_tracking_id'));

  assert.throws(
    () => generateTrackingSnippets({ trackingId: 'trk_1");alert(1);//' }),
    /Unsafe|Invalid trackingId/i
  );
  assert.throws(
    () => generateTrackingSnippets({ trackingId: 'trk_719084467c49', apiBaseUrl: 'javascript:alert(1)' }),
    /Invalid apiBaseUrl/i
  );
  assert.throws(
    () => generateTrackingSnippets({ trackingId: 'trk_719084467c49', cdnUrl: 'https://cdn.example.com/"><script>' }),
    /Invalid cdnUrl/i
  );
});

test('mountLocalTracker only mounts once on localhost in dev mode with a valid trackingId', () => {
  const trackingId = 'trk_local_dashboard_test';
  assert.equal(isValidTrackingId(trackingId, { allowAuto: false }), true);
  assert.equal(mountLocalTracker({ isDev: true, trackingId }), false);

  const appended = [];
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;

  try {
    globalThis.window = { location: { hostname: 'app.webpulseanalytics.tech' } };
    globalThis.document = {
      querySelector: () => null,
      createElement: () => ({ setAttribute() {} }),
      head: { appendChild: (el) => appended.push(el) },
    };
    assert.equal(mountLocalTracker({ isDev: true, trackingId }), false);
    assert.equal(mountLocalTracker({ isDev: false }), false);

    globalThis.window = { location: { hostname: 'localhost' } };
    globalThis.document = {
      querySelector: () => (appended.length > 0 ? appended[0] : null),
      createElement: () => {
        const attrs = {};
        return {
          defer: false,
          src: '',
          setAttribute(k, v) {
            attrs[k] = v;
          },
          getAttribute(k) {
            return attrs[k];
          },
        };
      },
      head: { appendChild: (el) => appended.push(el) },
    };

    assert.equal(mountLocalTracker({ isDev: true }), false);
    assert.equal(mountLocalTracker({ isDev: false, trackingId }), false);
    window.location.pathname = '/reset-password';
    assert.equal(mountLocalTracker({ isDev: true, trackingId }), false);
    window.location.pathname = '/';
    assert.equal(mountLocalTracker({ isDev: true, trackingId }), true);
    assert.equal(appended.length, 1);
    assert.equal(appended[0].src, '/api/v1/track/script.js');
    assert.equal(appended[0].getAttribute('data-site'), trackingId);
    assert.equal(mountLocalTracker({ isDev: true, trackingId }), false);
    assert.equal(appended.length, 1);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test('browser snippets reject private keys as tracking IDs', () => {
  assert.throws(() => generateTrackingSnippets({ trackingId: 'wpk_' + 'a'.repeat(32) }), /Invalid trackingId/);
});
