import { closeLocalLimits } from './services/sharedLimits.js';
import http from 'node:http';
import { Server } from 'socket.io';

import createApp from './app.js';
import setupVisitorSocket from './socket/visitorSocket.js';
import { scheduleCleanup } from './services/cleanup.js';
import { configureAdapter } from './socket/adapter.js';
import { runtimeConfig } from './config/runtime.js';
import { env } from './config/env.js';
import { isAllowedOrigin } from './config/origins.js';

const runtime = runtimeConfig(process.env);
const app = createApp();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
    methods: ['GET', 'POST'],
    credentials: true,
  },
  // CORS does not apply to raw WebSocket upgrades, so validate the Origin
  // header for every transport as well.
  allowRequest: (req, callback) => {
    const origin = req.headers.origin;
    if (!origin || isAllowedOrigin(origin)) return callback(null, true);
    return callback(null, false);
  },
  transports: runtime.socketUrl ? ['websocket'] : ['websocket', 'polling'],
  pingTimeout: 30000,
  pingInterval: 25000,
});

io.engine.on('connection_error', (err) => {
  if (process.env.NODE_ENV !== 'production') {
    console.debug('[Socket] Engine connection notice:', err.message, err.code);
  }
});

const closeAdapter = await configureAdapter(io, runtime);

// Expose io globally so controllers/services can push real-time updates
global.io = io;

// Socket.io real-time visitor updates
setupVisitorSocket(io);

let stopCleanup;
export default server;
if (process.env.WP_RUNTIME !== 'vercel-functions') server.listen(env.port, process.env.NODE_ENV === 'test' && process.env.WP_LOOPBACK_ONLY === 'true' ? '127.0.0.1' : undefined, () => {
  console.log('Server running on port %d', env.port);
  if (runtime.cleanup === 'inline') stopCleanup = scheduleCleanup();
});

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  const deadline = setTimeout(() => process.exit(1), 15000);
  deadline.unref();
  try {
    await Promise.all([stopCleanup?.(), io.close()]);
  } finally {
    closeAdapter();
    closeLocalLimits();
    delete global.io;
  }
}
if (process.env.WP_RUNTIME !== 'vercel-functions') {
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
