import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../src/main.js';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('starting the CLI requires explicit enablement', () => {
  const main = fileURLToPath(new URL('../src/main.js', import.meta.url));
  const child = spawnSync(process.execPath, [main], {
    env: { SystemRoot: process.env.SystemRoot },
    windowsHide: true,
    timeout: 5000,
    encoding: 'utf8',
  });
  assert.equal(child.status, 1);
  assert.match(child.stderr, /disabled/);
});

test('loopback-only health, serialized polls and drain before closing storage', async () => {
  let closed = false,
    running = false,
    calls = 0;
  const worker = await start({
    port: 0,
    interval: 1,
    async tick(signal) {
      assert.equal(running, false);
      running = true;
      if (++calls > 1) await new Promise((resolve) => signal.addEventListener('abort', resolve));
      running = false;
    },
    close() {
      assert.equal(running, false);
      closed = true;
    },
  });
  try {
    assert.equal(worker.address.address, '127.0.0.1');
    for (const path of ['live', 'ready']) {
      const res = await fetch('http://127.0.0.1:' + worker.address.port + '/health/' + path);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { ok: true });
    }
  } finally {
    await worker.shutdown();
  }
  assert.equal(closed, true);
  assert.equal(calls, 2);
});
