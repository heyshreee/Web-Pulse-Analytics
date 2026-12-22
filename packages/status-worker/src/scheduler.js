import { performance } from 'node:perf_hooks';

// One bounded batch per tick. PostgreSQL enforces fleet-wide caps and owns the clock.
export async function tick(pool, execute, signal) {
  await pool.query('select wp_status.schedule()');
  const tasks = [];
  let results;
  try {
    for (let i = 0; i < 4 && !signal.aborted; i++) {
      const started = performance.now();
      const {
        rows: [{ job }],
      } = await pool.query('select wp_status.claim() job');
      if (!job) break;
      const budget = Math.floor(job.budget - (performance.now() - started) - 500);
      tasks.push(
        run(pool, execute, job, budget, signal).then(
          () => true,
          () => false,
        ),
      );
    }
  } finally {
    results = await Promise.all(tasks);
  }
  if (results.includes(false)) throw Error('Completion unavailable');
}

async function run(pool, execute, job, budget, signal) {
  let result;
  try {
    if (signal.aborted || budget < 100) throw Error();
    result = await execute(job, AbortSignal.any([signal, AbortSignal.timeout(budget)]));
  } catch {
    result = { outcome: 'worker' };
  }
  await pool.query('select wp_status.complete($1,$2,$3,$4,$5)', [
    job.id,
    job.token,
    result.outcome,
    result.code ?? null,
    result.latency ?? null,
  ]);
}
