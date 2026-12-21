import { preview } from 'vite';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const chrome = process.env.CHROME_BIN || (process.platform === 'win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const app = process.argv[2];
assert.ok(['marketing', 'web-v1', 'web-v2'].includes(app));
const server = await preview({ root: resolve('packages', app), configFile: app === 'marketing' ? undefined : false,
  preview: { host: '127.0.0.1', port: 0, open: false } });
try {
  if (app === 'marketing') {
    const base = 'http://127.0.0.1:' + server.httpServer.address().port;
    for (const path of ['/tracker.js', '/tracker.js?v=1']) {
      const response = await fetch(base + path, { headers: { Accept: 'text/html,*/*' } });
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /^application\/javascript/);
      assert.equal(response.headers.get('access-control-allow-origin'), '*');
      assert.equal(response.headers.get('cross-origin-resource-policy'), 'cross-origin');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      const source = await response.text();
      assert.ok(source.includes('/api/v1') && !source.includes('<!doctype'), 'Expected tracker SDK');
    }
  }
  const routes = app === 'marketing' ? ['/pricing'] : ['/login'];
  if (app === 'marketing' && process.argv.includes('--docs')) {
    const config = JSON.parse(await readFile('packages/marketing/vercel.json', 'utf8'));
    const root = config.redirects.find(rule => rule.source === '/');
    assert.deepEqual(root.has, [{ type: 'host', value: 'docs.webpulseanalytics.tech' }]);
    assert.equal(root.destination, 'https://www.docs.webpulseanalytics.tech/');
    assert.equal(config.redirects.find(rule => rule.source === '/docs').destination, root.destination);
    routes.push('/docs', '/docs/deployment#community', '/docs/getting-started#quick-start');
  }
  for (const route of routes) {
    for (const width of [390, 1280]) {
      const profile = await mkdtemp(join(tmpdir(), 'wp-smoke-'));
      try {
        const { stdout } = await promisify(execFile)(chrome, [
          '--headless', '--disable-gpu', '--disable-gpu-shader-disk-cache', '--disable-background-networking', '--disable-extensions',
          '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
          '--user-data-dir=' + profile, '--window-size=' + width + ',860',
          '--virtual-time-budget=6000', '--dump-dom',
          'http://127.0.0.1:' + server.httpServer.address().port + route
        ], { timeout: 35000, maxBuffer: 5000000, windowsHide: true });
        assert.ok(/<h[12][ >]/i.test(stdout), 'No page heading');
        if (route.startsWith('/docs')) {
          const [path, fragment] = route.split('#');
          const canonical = 'https://www.docs.webpulseanalytics.tech' + (path === '/docs' ? '/' : path);
          assert.ok(stdout.includes('href="' + canonical + '"'), 'Missing docs canonical');
          assert.ok(stdout.includes(fragment ? 'id="' + fragment + '"' : 'build with WebPulse'), 'Missing content at ' + route);
        } else if (app === 'marketing') assert.ok(/Enterprise/i.test(stdout), 'Missing pricing tiers');
        else assert.ok(/<input[^>]*type="email"/i.test(stdout), 'Missing sign-in field');
        console.log(app, route, width, 'rendered');
      } finally {
        await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }
    }
  }
} finally {
  await server.close();
}
