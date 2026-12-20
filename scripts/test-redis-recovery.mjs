import assert from 'node:assert/strict';
import { spawn, fork } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { configureAdapter } from '../packages/server/src/socket/adapter.js';

const host = '127.0.0.1';
async function listen(server) {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
}
const reservation = createServer();
const port = await listen(reservation);
await new Promise((r) => reservation.close(r));
const dir = mkdtempSync(join(tmpdir(), 'wp-redis-'));
const socketUrl = 'redis://' + host + ':' + port;
const config = { WP_LOCAL_REDIS_URL: socketUrl };
const nodes = [];
const workers = [];
async function request(index, path, status) {
  const response = await fetch('http://' + host + ':' + workers[index].port + path, {
    method: path === '/api' ? 'GET' : 'POST',
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, status);
  if (status === 503) assert.equal((await response.json()).code, 'LIMIT_STORE_UNAVAILABLE');
  else await response.text();
}
let redis, client;
async function start() {
  redis = spawn(
    'redis-server',
    ['--bind', host, '--port', String(port), '--dir', dir, '--save', '', '--appendonly', 'no'],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  await new Promise((resolve, reject) => {
    redis.once('error', reject);
    redis.once('exit', () => reject(Error('Redis failed to start')));
    redis.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('Ready to accept connections')) resolve();
    });
  });
  console.log(new Date().toISOString(), 'Redis started', redis.pid);
}
async function stop() {
  if (!redis?.pid || redis.exitCode !== null || redis.signalCode) return;
  const exited = once(redis, 'exit');
  redis.kill('SIGTERM');
  await exited;
  console.log(new Date().toISOString(), 'Redis stopped', redis.pid);
}
try {
  await start();
  for (const index of [0, 1]) {
    const worker = fork(new URL('./acceptance/redis-http.mjs', import.meta.url), [String(port)]);
    workers.push(worker);
    worker.port = await new Promise((resolve, reject) => {
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', () => reject(Error('Limiter process did not start')));
    });
    console.log('HTTP limiter process ready', worker.pid);
    const limits = await import('../packages/server/src/services/sharedLimits.js?instance=' + index);
    const http = createServer();
    const io = new Server(http);
    const node = { io, limits, port: await listen(http) };
    nodes.push(node);
    node.close = await configureAdapter(io, { socketUrl, tier: 'fixture' });
  }
  client = connect('http://' + host + ':' + nodes[1].port, { transports: ['websocket'] });
  await once(client, 'connect');
  async function exercise() {
    for (const path of ['/api', '/ingest']) {
      await request(0, path, 204);
      await request(1, path, 429);
    }
    for (const burst of [0, 1]) {
      const consume = (node) => node.limits.sharedLimit('fixture', 1, burst, config);
      assert.equal((await consume(nodes[0])).allowed, true);
      assert.equal((await consume(nodes[1])).allowed, false);
    }
    const received = once(client, 'fixture', { signal: AbortSignal.timeout(4000) });
    nodes[0].io.emit('fixture', redis.pid);
    assert.deepEqual(await received, [redis.pid]);
    console.log('Distributed API and ingestion limits and cross-node socket delivery passed');
  }
  await exercise();
  await stop();
  await request(0, '/api', 503);
  await request(1, '/ingest', 503);
  for (const burst of [0, 1])
    await assert.rejects(nodes[0].limits.sharedLimit('fixture', 1, burst, config), {
      statusCode: 503,
      code: 'LIMIT_STORE_UNAVAILABLE',
    });
  console.log('Both limits failed closed');
  await start();
  await delay(2500);
  await exercise();
} finally {
  for (const worker of workers) if (worker.connected) worker.disconnect();
  client?.disconnect();
  try {
    await Promise.all(
      nodes.map(async (node) => {
        try {
          await node.io.close();
          // Drain unsubscribe commands before disconnecting ioredis.
          if (redis.exitCode === null && !redis.signalCode) {
            await node.io.of('/').adapter.pubClient?.ping();
            await node.io.of('/').adapter.subClient?.ping();
          }
        } finally {
          node.close?.();
          node.limits.closeLocalLimits();
        }
      }),
    );
  } finally {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  }
}
