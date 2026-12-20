import { expect, test } from 'vitest';
import { validateFrontend, deploymentGuard } from '../../../scripts/frontend-environment.mjs';
import { compileTracker } from '../scripts/tracker-asset.mjs';
import { readFileSync } from 'node:fs';

test('SPA fallback excludes SDK and assets even when the file is missing', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const fallback = config.rewrites.filter(rule => rule.destination === '/index.html');
  const routesToHtml = path => fallback.some(rule =>
    new RegExp('^' + rule.source + '$').test(new URL(path, 'https://cdn.example.org').pathname));
  for (const path of ['/tracker.js', '/tracker.js?v=1', '/assets/app.css']) {
    expect(routesToHtml(path)).toBe(false);
  }
  expect(routesToHtml('/docs/getting-started')).toBe(true);
  expect(routesToHtml('/docs/deployment')).toBe(true);
});

const preview = {
  VITE_API_URL: 'https://api.example.org/api',
  VITE_V1_APP_URL: 'https://app.example.org',
  VITE_V2_APP_URL: 'https://beta.example.org',
  VITE_MARKETING_URL: 'https://www.example.org',
  VITE_CDN_URL: 'https://www.example.org',
};

test('preview fails closed on live services, missing origins or browser database config', () => {
  expect(() => validateFrontend(preview, 'preview')).not.toThrow();
  for (const override of [
    { VITE_API_URL: 'https://api.webpulseanalytics.tech' }, { VITE_SOCKET_URL: 'http://localhost:3000' },
    { VITE_CDN_URL: 'https://cdn.webpulseanalytics.tech.' }, { VITE_CDN_URL: '' }, { VITE_RAZORPAY_KEY_ID: 'live' }, { VITE_SUPABASE_ANON_KEY: 'fixture' },
    { VITE_API_URL: 'https://user@api.example.org' },
  ]) expect(() => validateFrontend({ ...preview, ...override }, 'preview')).toThrow();
  expect(() => validateFrontend(preview, 'production')).toThrow();
  expect(deploymentGuard().apply).toBe('build');
});

test('development CSP allows the configured loopback API and socket ports only', () => {
  const plugin = deploymentGuard({ allowCustom: true });
  plugin.configResolved({ command: 'serve', env: {
    VITE_API_URL: 'http://127.0.0.1:3100/api',
    VITE_SOCKET_URL: 'http://127.0.0.1:3200',
  } });
  for (const app of ['marketing', 'web-v1', 'web-v2']) {
    const html = readFileSync(new URL('../../' + app + '/index.html', import.meta.url), 'utf8');
    const policy = plugin.transformIndexHtml(html).match(/connect-src [^;]+;/)[0];
    expect(policy).toContain('http://127.0.0.1:3100 ');
    expect(policy).toContain('ws://127.0.0.1:3200 ');
    expect(policy).not.toContain('127.0.0.1:*');
  }
});

test('the CDN artifact targets the configured v1 API and keeps browser-only SDK semantics', async () => {
  const code = await compileTracker(preview.VITE_API_URL);
  expect(code).toContain('https://api.example.org/api/v1');
  expect(code).not.toContain('api/v1/api/v1');
  await expect(compileTracker('https://api.example.org/?secret=invalid')).rejects.toThrow();
  await expect(compileTracker('ftp://api.example.org')).rejects.toThrow();
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const headers = config.headers.find(rule => rule.source === '/tracker.js').headers;
  expect(headers).toContainEqual({ key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' });
  expect(headers.some(h => h.key === 'Access-Control-Allow-Credentials')).toBe(false);
});
