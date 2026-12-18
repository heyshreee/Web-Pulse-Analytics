import test from 'node:test';
import assert from 'node:assert/strict';
import { addWebPulseSources } from '../src/index.js';

test('CSP preserves fallback sources, specific script rules and unrelated directives', () => {
  const { policy } = addWebPulseSources("default-src 'self'; script-src-elem https://static.example; object-src 'none';");
  assert.equal(policy, "default-src 'self'; script-src-elem https://static.example https://cdn.webpulseanalytics.tech; object-src 'none'; connect-src 'self' https://api.webpulseanalytics.tech;");
  assert.equal(addWebPulseSources(policy).policy, policy);
  assert.match(addWebPulseSources().policy, /script-src 'self' https:\/\/cdn\./);
});

test('CSP refuses ambiguous policies and explicit restrictions', () => {
  for (const input of ["default-src 'none'", "script-src 'nonce-test'", "default-src 'strict-dynamic'",
    "script-src x; SCRIPT-SRC y", 'default-src a, default-src b', 'default-src a\nX: y']) {
    assert.ok(addWebPulseSources(input).error);
  }
});

test('CSP follows the active tracker host and rejects invalid sources', () => {
  const sources = { script: 'https://static.example', connect: 'http://localhost:3000' };
  const { policy } = addWebPulseSources("default-src 'self'; img-src data:", sources);
  assert.equal(policy, "default-src 'self'; img-src data:; script-src 'self' https://static.example; connect-src 'self' http://localhost:3000;");
  assert.ok(addWebPulseSources('', { script: 'https://example.com/script.js' }).error);
});
