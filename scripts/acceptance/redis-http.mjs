// Local HTTP transport for the actual Community limiters. Spawned only by test-redis-recovery.
import './local-environment.mjs';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';

const port = Number(process.argv[2]);
if (!process.send || !Number.isInteger(port) || port < 1 || port > 65535)
  throw Error('Run test-redis-recovery.mjs');
Object.assign(process.env, {
  CLOUD_MODE: 'false',
  BILLING_HOLD: 'true',
  BILLING_ENABLED: 'false',
  JWT_SECRET: randomBytes(32).toString('hex'),
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_SERVICE_KEY: 'fixture',
  COMMUNITY_API_RPM: '1',
  COMMUNITY_INGESTION_EPS: '1',
  COMMUNITY_INGESTION_BURST: '1',
  WP_LOCAL_REDIS_URL: 'redis://127.0.0.1:' + port,
});
const { apiPlanLimiter, consumeIngestionToken } = await import(
  '../../packages/server/src/middlewares/rateLimiter.js'
);
const { closeLocalLimits } = await import('../../packages/server/src/services/sharedLimits.js');
const { errorHandler } = await import('../../packages/server/src/middlewares/errorHandler.js');
const app = express();
app.get('/api', apiPlanLimiter, (_req, res) => res.sendStatus(204));
app.post('/ingest', async (_req, res) => {
  const result = await consumeIngestionToken({ projectId: 'fixture' });
  res.sendStatus(result.allowed ? 204 : 429);
});
app.use(errorHandler);
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
process.on('disconnect', () => {
  closeLocalLimits();
  server.close(() => process.exit(0));
});
process.send(server.address().port);
