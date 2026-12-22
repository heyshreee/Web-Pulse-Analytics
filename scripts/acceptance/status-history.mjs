import assert from 'node:assert/strict';

export async function exerciseHistory(db, api, page, component) {
  const row = async (sql, ...args) => (await db.query(sql, args)).rows[0];
  const { id } = await row('select id from status_monitors where component_id=$1', component);
  const history = async () =>
    (await api.query("select status_snapshot('audit-page','history',25,null) h")).rows[0].h.items;
  await row('update status_pages set published=true where id=$1', page);
  const day = 86400000;
  const start = Math.floor(Date.now() / day) * day - 32 * day;
  const time = (min) => new Date(start + min * 60000);
  for (const end of [1, 0.5]) {
    const w = await row(
      "insert into status_maintenance(page_id,title,starts_at,ends_at,declared_at) values ($1,'Window',$2,$3,$4) returning id",
      page,
      time(0),
      time(end),
      time(-10),
    );
    await row(
      'insert into status_maintenance_components(page_id,maintenance_id,component_id,declared_at) values ($1,$2,$3,$4)',
      page,
      w.id,
      component,
      time(-10),
    );
  }
  const insert = async (min, outcome, slots = 1) =>
    row(
      'insert into status_checks(monitor_id,scheduled_at,outcome,slots) values ($1,$2,$3,$4)',
      id,
      time(min),
      outcome,
      slots,
    );
  await insert(-1, 'worker');
  await insert(0, 'timeout');
  for (let minute = 1; minute <= 9; minute++) await insert(minute, 'ok');
  await assert.rejects(insert(9, 'ok'), { code: '23505' });
  await insert(1439, 'missed', 3);
  assert.deepEqual(await history(), []);
  await row('update status_components set visible=true where id=$1', component);
  const before = await history();
  const find = (min) => before.find((entry) => entry.date === time(min).toISOString().slice(0, 10));
  assert.deepEqual(find(0), {
    date: time(0).toISOString().slice(0, 10),
    successes: 9,
    completed: 10,
    missing: 1,
    adjusted_successes: 9,
    adjusted_completed: 9,
    raw_uptime: 90,
    adjusted_uptime: 100,
  });
  assert.equal(find(-1).raw_uptime, null);
  assert.equal(find(1440).adjusted_uptime, null);
  assert.equal(find(1440).missing, 2);
  const hourly = await row(
    'select sum(completed)::int completed,sum(missing)::int missing,sum(adjusted_completed)::int adjusted from status_hourly_aggregates where monitor_id=$1 and bucket between $2 and $3',
    id,
    time(-60),
    time(1440),
  );
  assert.deepEqual(hourly, { completed: 10, missing: 4, adjusted: 9 });
  await api.query('set role wp_status_worker');
  assert.equal((await api.query('select wp_status.cleanup() removed')).rows[0].removed, 12);
  assert.equal((await api.query('select wp_status.cleanup() removed')).rows[0].removed, 0);
  await api.query('set role service_role');
  assert.deepEqual(await history(), before);
  await row('update status_pages set published=false where id=$1', page);
  await assert.rejects(history(), { code: 'PT404' });
}
