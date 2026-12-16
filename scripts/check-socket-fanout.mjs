// Integration check with two loopback-only Socket.IO servers and disposable Redis.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { configureAdapter } from '../packages/server/src/socket/adapter.js';

const port = Number(process.argv[2]);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const socketUrl = 'redis://127.0.0.1:' + port;
const tier = 'test-' + randomUUID();
const servers = [];
const closeAdapters = [];
const room = randomUUID();
const timeout = AbortSignal.timeout(15000);
let client;
try {
  for (let i = 0; i < 2; i++) {
    const http = createServer();
    const io = new Server(http, { transports: ['websocket'] });
    servers.push(io);
    closeAdapters.push(await configureAdapter(io, { socketUrl, tier }));
    io.on('connection', socket => {
      socket.join(room);
      socket.emit('joined');
    });
    http.listen(0, '127.0.0.1');
    await once(http, 'listening', { signal: timeout });
  }
  const url = 'http://127.0.0.1:' + servers[1].httpServer.address().port;
  client = connect(url, { transports: ['websocket'], reconnection: false });
  await once(client, 'joined', { signal: timeout });
  const delivered = once(client, 'visitor_update', { signal: timeout });
  servers[0].to(room).emit('visitor_update', { project: room });
  assert.deepEqual(await delivered, [{ project: room }]);
  console.log('WebSocket room delivery across two servers passed');
} finally {
  client?.disconnect();
  await Promise.all(servers.map(io => io.close()));
  closeAdapters.forEach(close => close());
}
