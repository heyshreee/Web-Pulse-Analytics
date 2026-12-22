import assert from 'node:assert/strict';
import { tick } from '../../packages/status-worker/src/scheduler.js';

export async function exerciseScheduler(db, api, component) {
  const second = await db.connect();
  const row = async (sql, ...args) => (await db.query(sql, args)).rows[0];
  const { id } = await row('select id from status_monitors where component_id=$1', component);
  const due = () => db.query('update status_monitors set next_due_at=clock_timestamp() where id=$1', [id]);
  const claim = async (client) => (await client.query('select wp_status.claim() job')).rows[0].job;
  const complete = async (job, outcome) =>
    (await api.query('select wp_status.complete($1,$2,$3,null,null) ok', [job.id, job.token, outcome])).rows[0].ok;
  try {
    await api.query('set role wp_status_worker');
    await second.query('set role wp_status_worker');
    await Promise.all([api.query('select wp_status.schedule()'), second.query('select wp_status.schedule()')]);
    const claims = (await Promise.all([claim(api), claim(second)])).filter(Boolean);
    assert.equal(claims.length, 1);
    const old = claims[0];
    assert.ok(old.budget > 0 && old.budget <= 18000);
    assert.equal(await claim(second), null);
    await db.query("update status_jobs set lease_until=clock_timestamp()-interval '1 second' where id=$1", [
      old.id,
    ]);
    const replacement = await claim(second);
    assert.notEqual(old.token, replacement.token);
    assert.equal(await complete(old, 'timeout'), false);
    assert.equal(await complete(replacement, 'worker'), true);
    assert.equal(await claim(api), null);
    await db.query('update status_jobs set available_at=clock_timestamp() where id=$1', [old.id]);
    const retry = await claim(api);
    assert.equal(await complete(retry, 'dns'), true);
    assert.equal(await complete(retry, 'dns'), false);
    await due();
    await api.query('select wp_status.schedule()');
    const stale = await claim(api);
    await db.query('update status_monitors set version=version+1 where id=$1', [id]);
    assert.equal(await complete(stale, 'timeout'), false);
    await db.query("update status_monitors set next_due_at=clock_timestamp()-interval '3 minutes' where id=$1", [
      id,
    ]);
    await tick(second, async () => ({ outcome: 'dns' }), new AbortController().signal);
    assert.equal(
      (await row("select slots from status_checks where outcome='missed' and monitor_id=$1", id)).slots,
      3,
    );
    await due();
    await api.query('select wp_status.schedule()');
    const late = await claim(api);
    await db.query('update status_jobs set deadline=now(),lease_until=now() where id=$1', [late.id]);
    assert.equal(await complete(late, 'timeout'), false);
    await api.query('select wp_status.schedule()');
    assert.equal(
      (await row("select count(*)::int n from status_checks where monitor_id=$1 and outcome='worker'", id)).n,
      1,
    );
    await due();
    await api.query('select wp_status.schedule()');
    const fresh = await claim(api);
    assert.equal(await complete(fresh, 'timeout'), false);
    const authorize = async (job) =>
      (await api.query('select wp_status.authorize($1,$2) ok', [job.id, job.token])).rows[0].ok;
    assert.equal(await authorize(stale), false);
    assert.equal(await authorize(fresh), true);
    assert.equal(await authorize(fresh), false);
    assert.equal((await row('select enabled from status_monitors where id=$1', id)).enabled, true);
    assert.equal(await complete(fresh, 'blocked'), true);
    assert.deepEqual(await row('select enabled,verified_until from status_monitors where id=$1', id), {
      enabled: false,
      verified_until: null,
    });
    await db.query('update status_monitors set next_due_at=now(),challenge_expires_at=now() where id=$1', [id]);
    await api.query('select wp_status.schedule()');
    assert.equal(await claim(api), null);
    await db.query("update status_monitors set challenge_expires_at=now()+interval '1 hour' where id=$1", [id]);
  } finally {
    await second.query('reset role');
    await api.query('set role service_role');
    second.release();
  }
}
