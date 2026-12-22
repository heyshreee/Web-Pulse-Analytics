import assert from 'node:assert/strict';

export async function exerciseDetection(db, page, component) {
  const row = async (sql, ...args) => (await db.query(sql, args)).rows[0];
  const { id } = await row('select id from status_monitors where component_id=$1', component);
  const manual = await row(
    "insert into status_incidents(page_id,title,severity) values ($1,'Manual','minor') returning id,started_at,state",
    page,
  );
  const all = async () =>
    (await db.query('select id,state,visible from status_incidents where automatic_monitor_id=$1', [id])).rows;
  let i = 0;
  const start = Date.now() + 10000;
  const time = (n) => new Date(start + n * 60000);
  async function check(...results) {
    for (const result of results)
      await row(
        'insert into status_checks(monitor_id,scheduled_at,outcome) values ($1,$2,$3)',
        id,
        time(i++),
        result,
      );
  }
  const window = await row(
    "insert into status_maintenance(page_id,title,starts_at,ends_at) values($1,'Planned',$2,$3) returning id",
    page,
    time(5),
    time(8),
  );
  await row(
    'insert into status_maintenance_components(page_id,maintenance_id,component_id) values($1,$2,$3)',
    page,
    window.id,
    component,
  );
  await check(
    'timeout',
    'ok',
    'connection',
    'worker',
    'timeout',
    'timeout',
    'tls',
    'oversize',
    'timeout',
    'unexpected_code',
  );
  assert.equal((await all()).length, 0);
  assert.equal((await row('select failures from status_monitors where id=$1', id)).failures, 2);
  assert.equal(
    (await row('select count(*)::int n from status_checks where monitor_id=$1 and maintenance', id)).n,
    3,
  );
  await check('timeout');
  const fault = (await all())[0];
  assert.equal(fault.state, 'investigating');
  assert.equal(fault.visible, false);
  assert.equal(
    (await row('select component_id from status_incident_components where incident_id=$1', fault.id)).component_id,
    component,
  );
  await check('connection', 'ok', 'dns', 'ok', 'timeout', 'ok');
  assert.deepEqual(await all(), [fault]);
  await check('ok');
  assert.deepEqual(await all(), [{ ...fault, state: 'resolved' }]);
  assert.deepEqual(await row('select id,started_at,state from status_incidents where id=$1', manual.id), manual);
}
