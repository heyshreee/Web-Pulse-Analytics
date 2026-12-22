import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { Pool } from 'pg';
import { execute } from './isolation.js';
import { tick } from './scheduler.js';

export async function start({ tick, close, port, interval = 1000 }) {
  const stop = new AbortController();
  let lastTick = 0;
  const server = createServer((req, res) => {
    const live = req.url === '/health/live';
    const ready = req.url === '/health/ready';
    const ok = live || (ready && lastTick > 0 && performance.now() - lastTick < 30000);
    res.writeHead(ok ? 200 : ready ? 503 : 404, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ ok }));
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const loop = (async () => {
    while (!stop.signal.aborted) {
      try {
        await tick(stop.signal);
        lastTick = performance.now();
      } catch {
        lastTick = 0;
        console.error('Status worker tick failed');
      }
      await sleep(interval, undefined, { signal: stop.signal }).catch(() => {});
    }
  })();
  return {
    address: server.address(),
    async shutdown() {
      stop.abort();
      server.close();
      await loop;
      await close();
    },
  };
}

export function databaseConfig(raw) {
  const url = new URL(raw);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.search ||
    url.hash ||
    !url.username ||
    !url.password ||
    !/^\/[\w-]+$/.test(url.pathname)
  )
    throw Error('Invalid worker configuration');
  return {
    host: url.hostname,
    port: Number(url.port || 5432),
    database: url.pathname.slice(1),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: url.hostname === '127.0.0.1' ? false : { rejectUnauthorized: true },
    options: '-c role=wp_status_worker',
    max: 5,
    connectionTimeoutMillis: 3000,
    statement_timeout: 4000,
    query_timeout: 5000,
    application_name: 'webpulse-status-worker',
  };
}

async function main() {
  if (process.env.WP_STATUS_WORKER_ENABLED !== 'true') throw Error('Disabled');
  const region = process.env.WP_STATUS_REGIONAL === 'true' ? process.env.WP_STATUS_REGION : 'single';
  if (
    !['primary', 'peer', 'single'].includes(region) ||
    (process.env.WP_STATUS_REGIONAL === 'true' && region === 'single')
  )
    throw Error('Invalid region');
  const pool = new Pool(databaseConfig(process.env.WP_STATUS_DATABASE_URL));
  pool.on('error', () => console.error('Status storage disconnected'));
  try {
    const {
      rows: [{ safe }],
    } = await pool.query(`select current_user='wp_status_worker' and not
      (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication or rolinherit)
      as safe from pg_roles where rolname=session_user`);
    if (!safe) throw Error('Invalid worker login');
    let cleanupAt = 0;
    const worker = await start({
      async tick(signal) {
        await tick(pool, (job, budget) => execute(pool, job, budget), signal, region);
        if (!signal.aborted && performance.now() >= cleanupAt) {
          const {
            rows: [{ health }],
          } = await pool.query('select wp_status.health() health');
          console.info(
            JSON.stringify({
              event: 'status_worker',
              ...health,
              connections: pool.totalCount,
              waiting: pool.waitingCount,
            }),
          );
          await pool.query('select wp_status.cleanup()');
          cleanupAt = performance.now() + 60000;
        }
      },
      port: Number(process.env.WP_STATUS_HEALTH_PORT || 9310),
      close: () => pool.end(),
    });
    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      const deadline = setTimeout(() => process.exit(1), 15000);
      await worker.shutdown();
      clearTimeout(deadline);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch (error) {
    await pool.end();
    throw error;
  }
}

if (import.meta.main)
  main().catch(() => {
    console.error('Status worker disabled or startup failed');
    process.exitCode = 1;
  });
