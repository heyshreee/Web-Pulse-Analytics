import { preview } from 'vite';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const chrome = process.env.CHROME_BIN || (process.platform === 'win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const app = process.argv[2];
assert.ok(['marketing', 'web-v1', 'web-v2'].includes(app));
const server = await preview({ root: resolve('packages', app), configFile: false,
  preview: { host: '127.0.0.1', port: 0, open: false } });
try {
  const route = app === 'marketing' ? '/pricing' : '/login';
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
      if (app === 'marketing') assert.ok(/Enterprise/i.test(stdout), 'Missing pricing tiers');
      else assert.ok(/<input[^>]*type="email"/i.test(stdout), 'Missing sign-in field');
      console.log(app, width, 'rendered');
    } finally {
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
} finally {
  await server.close();
}
