import test from 'node:test';
import assert from 'node:assert/strict';
import {
  documentationUrl,
  getCanonicalAppUrl,
  getSafeReturnUrl,
  isTrustedOrigin,
  isValidHttpOrigin,
  normalizeOrigin,
} from '../src/urls.js';

test('documentation links skip the index redirect and retain article context', () => {
  const root = 'https://www.docs.webpulseanalytics.tech/';
  assert.equal(documentationUrl(), root);
  assert.equal(documentationUrl('/docs/?ref=app#intro'), root + '?ref=app#intro');
  assert.equal(documentationUrl('/docs/api/events?q=1#example'), root + 'docs/api/events?q=1#example');
});

test('normalizeOrigin trims whitespace, trailing slashes, and lowercases pure origins', () => {
  assert.equal(normalizeOrigin('https://app.webpulseanalytics.tech/'), 'https://app.webpulseanalytics.tech');
  assert.equal(normalizeOrigin('  HTTPS://App.WebPulseAnalytics.Tech/// '), 'https://app.webpulseanalytics.tech');
  assert.equal(normalizeOrigin('https://app.webpulseanalytics.tech:443/'), 'https://app.webpulseanalytics.tech');
  assert.equal(normalizeOrigin('http://localhost:5175/'), 'http://localhost:5175');
  assert.equal(normalizeOrigin('https://app.webpulseanalytics.tech/evil/path/'), 'https://app.webpulseanalytics.tech/evil/path');
  assert.equal(normalizeOrigin(''), '');
  assert.equal(normalizeOrigin(null), '');
});

test('isValidHttpOrigin enforces strict http(s) origin syntax', () => {
  assert.equal(isValidHttpOrigin('https://api.webpulseanalytics.tech'), true);
  assert.equal(isValidHttpOrigin('https://api.webpulseanalytics.tech/'), true);
  assert.equal(isValidHttpOrigin('http://localhost:3000'), true);
  assert.equal(isValidHttpOrigin('http://127.0.0.1:5173'), true);

  assert.equal(isValidHttpOrigin('example.com'), false);
  assert.equal(isValidHttpOrigin('https://*.webpulseanalytics.tech'), false);
  assert.equal(isValidHttpOrigin('https://api.webpulseanalytics.tech/api/v1'), false);
  assert.equal(isValidHttpOrigin('https://api.webpulseanalytics.tech?a=1'), false);
  assert.equal(isValidHttpOrigin('https://api.webpulseanalytics.tech#hash'), false);
  assert.equal(isValidHttpOrigin('https://user:pass@api.webpulseanalytics.tech'), false);
  assert.equal(isValidHttpOrigin('javascript:alert(1)'), false);
  assert.equal(isValidHttpOrigin('ftp://files.example.com'), false);
  assert.equal(isValidHttpOrigin('http://999.999.999.999'), false);
  assert.equal(isValidHttpOrigin(''), false);
  assert.equal(isValidHttpOrigin(null), false);
});

test('isTrustedOrigin validates canonical production, dev, and explicit extra origins', () => {
  assert.equal(isTrustedOrigin('https://webpulseanalytics.tech'), true);
  assert.equal(isTrustedOrigin('https://www.webpulseanalytics.tech/'), true);
  assert.equal(isTrustedOrigin('https://app.webpulseanalytics.tech'), true);
  assert.equal(isTrustedOrigin('https://beta.webpulseanalytics.tech'), true);
  assert.equal(isTrustedOrigin('https://api.webpulseanalytics.tech'), true);
  assert.equal(isTrustedOrigin('http://localhost:5173'), true);
  assert.equal(isTrustedOrigin('http://localhost:5175/'), true);
  assert.equal(isTrustedOrigin('http://127.0.0.1:5174'), true);

  assert.equal(isTrustedOrigin('http://app.webpulseanalytics.tech'), false);
  assert.equal(isTrustedOrigin('https://evil.com'), false);
  assert.equal(isTrustedOrigin('https://evil-webpulseanalytics.tech'), false);
  assert.equal(isTrustedOrigin('https://app.webpulseanalytics.tech.evil.com'), false);
  assert.equal(isTrustedOrigin('https://app.webpulseanalytics.tech/path'), false);
  assert.equal(isTrustedOrigin('http://localhost:5173', { includeDevOrigins: false }), false);
  assert.equal(isTrustedOrigin('https://preview.example.com', { extraOrigins: ['https://preview.example.com/'] }), true);
  assert.equal(isTrustedOrigin(''), false);
  assert.equal(isTrustedOrigin(undefined, { allowEmpty: true }), true);
});

test('getSafeReturnUrl allows safe relative/trusted paths and blocks open redirects', () => {
  const current = 'https://app.webpulseanalytics.tech';

  assert.equal(getSafeReturnUrl('/dashboard/settings', '/dashboard', current), '/dashboard/settings');
  assert.equal(getSafeReturnUrl('/dashboard/projects?tab=events', '/dashboard', current), '/dashboard/projects?tab=events');
  assert.equal(getSafeReturnUrl('https://app.webpulseanalytics.tech/dashboard/billing', '/dashboard', current), '/dashboard/billing');
  assert.equal(
    getSafeReturnUrl('https://beta.webpulseanalytics.tech/dashboard', '/dashboard', current),
    'https://beta.webpulseanalytics.tech/dashboard'
  );
  assert.equal(
    getSafeReturnUrl('https://webpulseanalytics.tech/pricing', '/dashboard', current),
    'https://webpulseanalytics.tech/pricing'
  );
  assert.equal(
    getSafeReturnUrl('http://localhost:5175/dashboard', '/dashboard', 'http://localhost:5173'),
    'http://localhost:5175/dashboard'
  );

  // Open redirect vectors
  assert.equal(getSafeReturnUrl('https://attacker.com/steal', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl('http://evil.com', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl('//evil.com/phish', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl('/\\evil.com', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl('\\\\evil.com', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl('https://app.webpulseanalytics.tech@evil.com/x', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl('javascript:alert(1)', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl('data:text/html,<script>alert(1)</script>', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl('/dashboard\n//evil.com', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl('evil.com', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl('', '/dashboard', current), '/dashboard');
  assert.equal(getSafeReturnUrl(null, '/dashboard', current), '/dashboard');
});

test('getCanonicalAppUrl resolves dev defaults, production domains, and env overrides', () => {
  // Dev defaults
  assert.equal(getCanonicalAppUrl('v1'), 'http://localhost:5173');
  assert.equal(getCanonicalAppUrl('v2'), 'http://localhost:5175');
  assert.equal(getCanonicalAppUrl('beta'), 'http://localhost:5175');
  assert.equal(getCanonicalAppUrl('marketing'), 'http://localhost:5174');
  assert.equal(getCanonicalAppUrl('api'), 'http://localhost:3000');

  // Production domain detection
  assert.equal(getCanonicalAppUrl('v1', { isProdDomain: true }), 'https://app.webpulseanalytics.tech');
  assert.equal(getCanonicalAppUrl('v2', { hostname: 'webpulseanalytics.tech' }), 'https://beta.webpulseanalytics.tech');
  assert.equal(getCanonicalAppUrl('marketing', { hostname: 'beta.webpulseanalytics.tech' }), 'https://webpulseanalytics.tech');
  assert.equal(getCanonicalAppUrl('api', { hostname: 'app.webpulseanalytics.tech' }), 'https://api.webpulseanalytics.tech');
  assert.equal(getCanonicalAppUrl('v1', { hostname: 'evil-webpulseanalytics.tech' }), 'http://localhost:5173');

  // Explicit env overrides (trailing slashes stripped)
  assert.equal(
    getCanonicalAppUrl('v1', { env: { VITE_V1_APP_URL: 'https://custom-v1.example.com/' } }),
    'https://custom-v1.example.com'
  );
  assert.equal(
    getCanonicalAppUrl('v2', { env: { VITE_V2_APP_URL: 'https://custom-v2.example.com///' } }),
    'https://custom-v2.example.com'
  );
  assert.equal(
    getCanonicalAppUrl('marketing', { env: { VITE_MARKETING_URL: 'https://custom-mkt.example.com/' } }),
    'https://custom-mkt.example.com'
  );
});

test('origin normalization removes only terminal slash runs', () => {
  const origin = 'https://app.example.com';
  const run = '/'.repeat(100000);
  assert.equal(normalizeOrigin(origin + run), origin);
  assert.equal(normalizeOrigin(origin + run + 'path'), origin + run + 'path');
});
