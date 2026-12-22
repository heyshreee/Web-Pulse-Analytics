// A synchronized wave per cadence, with the real polling interval and synthetic
// network timing. No external database URL, DNS client or target transport.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { Pool } from 'pg';
import { databaseConfig } from '../packages/status-worker/src/main.js';
import { tick } from '../packages/status-worker/src/scheduler.js';

process.env.EDITION = 'cloud';
const { startLocalDatabase, freePort, waitForHttp, killProc } = await import('./acceptance/local-database.mjs');
const fixture = await startLocalDatabase();
const db = fixture.dbPool;
const row = async (sql, ...values) => (await db.query(sql, values)).rows[0];
const password = randomBytes(24).toString('hex');
const url = 'postgresql://wp_local_runner:' + password + '@127.0.0.1:' + db.options.port + '/cloud';
const pool = new Pool(databaseConfig(url));
const signal = new AbortController().signal;
const count = 64;
async function startup() {
  await db.query(
    "create role wp_local_runner login noinherit password '" +
      password +
      "'; grant wp_status_worker to wp_local_runner",
  );
  const port = await freePort();
  const child = spawn(process.execPath, ['packages/status-worker/src/main.js'], {
    windowsHide: true,
    stdio: 'ignore',
    env: {
      SystemRoot: process.env.SystemRoot,
      WP_STATUS_WORKER_ENABLED: 'true',
      WP_STATUS_DATABASE_URL: url,
      WP_STATUS_HEALTH_PORT: String(port),
    },
  });
  try {
    await waitForHttp('http://127.0.0.1:' + port + '/health/ready', 10000);
    const response = await fetch('http://127.0.0.1:' + port + '/health/ready');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).ok, true);
  } finally {
    killProc(child);
  }
  assert.equal((await pool.query('select current_user')).rows[0].current_user, 'wp_status_worker');
  await assert.rejects(pool.query('select id from public.users'), { code: '42501' });
}
async function seed() {
  for (let i = 0; i < 4; i++) {
    const owner = randomUUID();
    await row('insert into users(id,email,custom_limits) values ($1,$2,$3)', owner, owner + '@example.test', {
      features: { status_pages: true },
      status: { pages: 1, monitors: 16, minInterval: 30 },
    });
    const org = await row(
      "insert into organizations(id,name,owner_id) values ($1,'Bench',$2) returning id",
      randomUUID(),
      owner,
    );
    const page = await row(
      "insert into status_pages(organization_id,name,slug) values ($1,'Benchmark',$2) returning id",
      org.id,
      'fixture-' + i,
    );
    const c = await row("insert into status_components(page_id,name) values ($1,'Test') returning id", page.id);
    await row(
      "insert into status_monitors(page_id,component_id,target_url,interval_seconds) select $1,$2,'https://shared.example.test/',300 from generate_series(1,16)",
      page.id,
      c.id,
    );
  }
}
async function caps() {
  const client = await db.connect();
  try {
    for (const [test, limit] of [
      ['hostname', 2],
      ['tenant', 4],
      ['global', 12],
    ]) {
      await client.query('begin');
      if (test !== 'hostname')
        await client.query("update status_monitors set target_url='https://'||id||'.example.test/'");
      if (test === 'tenant')
        await client.query(
          "update status_monitors set next_due_at=now()+interval '1 hour' where page_id<>(select page_id from status_monitors limit 1)",
        );
      await client.query('set local role wp_status_worker');
      await client.query('select wp_status.schedule()');
      for (let i = 0; i <= limit; i++)
        assert.equal(Boolean((await client.query('select wp_status.claim() j')).rows[0].j), i < limit, test);
      await client.query('rollback');
    }
  } finally {
    await client.query('rollback');
    client.release();
  }
}
async function wave(seconds) {
  await row(
    "update status_monitors set target_url='https://'||id||'.example.test/',interval_seconds=$1,next_due_at=statement_timestamp()",
    seconds,
  );
  const start = performance.now();
  await pool.query('select wp_status.schedule()');
  const health = async () => (await pool.query('select wp_status.health() h')).rows[0].h;
  const backlog = (await health()).pending;
  assert.equal(backlog, count);
  let done = 0,
    peak = 0,
    waiters = 0,
    oldest = 0;
  const sample = () => {
    peak = Math.max(peak, pool.totalCount - pool.idleCount);
    waiters = Math.max(waiters, pool.waitingCount);
  };
  const timer = setInterval(sample, 2);
  try {
    while (done < count) {
      assert.ok(performance.now() - start < seconds * 1000, 'wave exceeded interval');
      oldest = Math.max(oldest, Number((await health()).oldest_seconds));
      await tick(
        pool,
        async (job) => {
          assert.equal(
            (await pool.query('select wp_status.authorize($1,$2) ok', [job.id, job.token])).rows[0].ok,
            true,
          );
          await sleep(100);
          done++;
          return { outcome: 'ok', latency: 100, code: 200 };
        },
        signal,
      );
      if (done < count) await sleep(1000);
    }
  } finally {
    clearInterval(timer);
  }
  const elapsed = (performance.now() - start) / 1000;
  assert.equal((await health()).pending, 0);
  const size = await row(
    "select count(*)::int n,avg(pg_column_size(c))::int bytes,pg_total_relation_size('public.status_checks')::int allocated from status_checks c where outcome='ok'",
  );
  const rollup = await row('select sum(completed)::int n from status_daily_aggregates');
  assert.equal(size.n, rollup.n);
  assert.equal(size.n % count, 0);
  console.log(
    JSON.stringify({ seconds, backlog, oldest, elapsed, perSecond: count / elapsed, peak, waiters, ...size }),
  );
}
try {
  await startup();
  await seed();
  await caps();
  for (const seconds of [300, 60, 30]) await wave(seconds);
} finally {
  await pool.end();
  await fixture.close();
}
