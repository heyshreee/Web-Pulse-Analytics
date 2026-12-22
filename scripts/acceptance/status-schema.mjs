import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { exerciseScheduler } from './status-scheduler.mjs';
import { exerciseDetection } from './status-detection.mjs';
import { exerciseHistory } from './status-history.mjs';

export async function testStatusSchema(t, { community, cloud, upgrade }) {
  const tables = async (db) =>
    (
      await db.query(`
    select table_name, column_name, data_type, is_nullable, column_default
    from information_schema.columns where table_schema='public' and starts_with(table_name, 'status_')
    order by table_name, ordinal_position`)
    ).rows;
  const functions = async (db) =>
    (
      await db.query(`
    select pg_get_functiondef(oid) as definition from pg_proc
    where pronamespace='public'::regnamespace and starts_with(proname, 'status_') order by proname`)
    ).rows;
  assert.deepEqual(await tables(community), []);
  assert.deepEqual(await functions(community), []);
  assert.deepEqual(await tables(cloud), await tables(upgrade));
  assert.deepEqual(await functions(cloud), await functions(upgrade));
  for (const sql of [
    "select tablename, indexdef from pg_indexes where schemaname='public' and starts_with(tablename,'status_') order by indexdef",
    "select tablename, policyname, roles, cmd, qual, with_check from pg_policies where schemaname='public' and starts_with(tablename,'status_') order by tablename,policyname",
    "select conname,pg_get_constraintdef(oid) from pg_constraint where starts_with(conname,'status_') order by conname",
    "select proname,pg_get_functiondef(oid),proacl::text from pg_proc where pronamespace='wp_status'::regnamespace order by proname",
  ])
    assert.deepEqual((await cloud.query(sql)).rows, (await upgrade.query(sql)).rows);
  for (const [edition, db] of Object.entries({ cloud, upgrade })) {
    await t.test(edition + ' Status authorization, revocation serialization and deletion', async () => {
      const owner = randomUUID(),
        admin = randomUUID(),
        org = randomUUID();
      const lock = await db.connect(),
        api = await db.connect();
      try {
        for (const role of ['anon', 'authenticated', 'service_role', 'wp_status_worker', 'wp_status_dispatch']) {
          await lock.query('set role ' + role);
          await assert.rejects(lock.query('select envelope from status_subscribers'), { code: '42501' });
          await assert.rejects(lock.query('select * from status_notifications'), { code: '42501' });
          await lock.query('reset role');
        }
        await api.query('set role wp_status_worker');
        assert.equal((await api.query('select wp_status.health() h')).rows[0].h.pending, 0);
        await assert.rejects(api.query('update status_pages set organization_id=null'), { code: '42501' });
        await assert.rejects(api.query('select * from status_checks'), { code: '42501' });
        await assert.rejects(api.query('select status_pages_api(null,null,null,null)'), { code: '42501' });
        await api.query('reset role');
        await lock.query(
          `insert into users(id,email,custom_limits)
          values ($1,'status-owner@example.test','{"features":{"status_pages":true},"status":{"pages":2,"monitors":1,"minInterval":60}}'),
          ($2,'status-admin@example.test',null)`,
          [owner, admin],
        );
        await lock.query("insert into organizations(id,owner_id,name) values ($1,$2,'Status')", [org, owner]);
        await lock.query(
          `insert into organization_members values
          ($1,$2,'owner','active'),($1,$3,'admin','active')`,
          [org, owner, admin],
        );
        const pages = async (actor, action, id, data = {}) =>
          (await api.query('select status_pages_api($1,$2,$3,$4) as value', [actor, action, id, data])).rows[0]
            .value;
        for (const role of ['anon', 'authenticated']) {
          await api.query('set role ' + role);
          await assert.rejects(api.query('select id from status_pages'), { code: '42501' });
          await assert.rejects(pages(owner, 'page.list', null, { organizationId: org }), { code: '42501' });
          await api.query('reset role');
        }
        await api.query('set role service_role');
        const page = await pages(owner, 'page.create', null, {
          organizationId: org,
          name: 'Original',
          slug: 'audit-page',
        });
        assert.equal(page.published, false);
        await lock.query('begin');
        const other = randomUUID();
        await lock.query("insert into organizations(id,owner_id,name) values ($1,$2,'Other')", [other, admin]);
        const second = (
          await lock.query(
            "insert into status_pages(organization_id,name,slug) values ($1,'Second','second') returning id",
            [other],
          )
        ).rows[0].id;
        for (const tenant of [page.id, second]) {
          for (const channel of ['email', 'webhook']) {
            const sub = (
              await lock.query(
                "insert into status_subscribers(page_id,channel,address_key,masked,envelope) values ($1,$2,repeat('a',64),'***',repeat('x',80)) returning id,generation",
                [tenant, channel],
              )
            ).rows[0];
            const enqueue = (id) =>
              lock.query(
                "insert into status_notifications(page_id,subscriber_id,generation,channel,event_key,kind,source_id,revision) values ($1,$2,$3,$4,'same','opened',$2,'a') on conflict do nothing",
                [id, sub.id, sub.generation, channel],
              );
            assert.equal((await enqueue(tenant)).rowCount, 1);
            assert.equal((await enqueue(tenant)).rowCount, 0);
            await lock.query('savepoint boundary');
            await assert.rejects(enqueue(tenant === second ? page.id : second), { code: '23503' });
            await lock.query('rollback to boundary');
          }
        }
        await lock.query('rollback');
        const component = await pages(admin, 'component.create', page.id, { name: 'Service' });
        await api.query("select status_monitors_api($1,'monitor.create',null,$2)", [
          owner,
          {
            componentId: component.id,
            targetUrl: 'https://service.example.test/',
            intervalSeconds: 60,
          },
        ]);
        await assert.rejects(
          api.query("select status_monitors_api($1,'monitor.create',null,$2)", [
            owner,
            {
              componentId: component.id,
              targetUrl: 'https://second.example.test/',
              intervalSeconds: 60,
            },
          ]),
          { code: 'PT409' },
        );
        await assert.rejects(
          api.query("insert into status_components(page_id,name) values ($1,'Orphan')", [randomUUID()]),
          { code: '23503' },
        );
        await exerciseScheduler(db, api, component.id);
        await exerciseDetection(db, page.id, component.id);
        await exerciseHistory(db, api, page.id, component.id);
        await lock.query('begin');
        await lock.query('select id from organizations where id=$1 for update', [org]);
        await lock.query('delete from organization_members where organization_id=$1 and user_id=$2', [org, admin]);
        const denied = assert.rejects(pages(admin, 'page.edit', page.id, { name: 'Late edit' }), {
          code: 'PT404',
        });
        // Confirm the writer is actually queued before releasing the removal.
        for (let attempt = 0; ; attempt++) {
          const { rows } = await lock.query('select pg_backend_pid() = any(pg_blocking_pids($1)) as blocked', [
            api.processID,
          ]);
          if (rows[0].blocked) break;
          assert.ok(attempt < 100, 'queued writer did not take the organization lock');
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        await lock.query('commit');
        await denied;
        assert.equal((await pages(owner, 'page.get', page.id)).name, 'Original');
        assert.equal((await api.query('select list_organizations($1) as orgs', [owner])).rows[0].orgs[0].id, org);
        await lock.query('delete from organizations where id=$1', [org]);
        assert.equal((await api.query('select id from status_monitors where page_id=$1', [page.id])).rowCount, 0);
        assert.equal(
          (await api.query('select id from status_components where id=$1', [component.id])).rowCount,
          0,
        );
        await assert.rejects(pages(owner, 'page.get', page.id), { code: 'PT404' });
      } finally {
        await lock.query('rollback');
        await api.query('reset role');
        await lock.query('delete from users where id=any($1)', [[owner, admin]]);
        api.release();
        lock.release();
      }
    });
  }
}
