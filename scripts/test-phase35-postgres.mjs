// Requires pg (via NODE_PATH or installed locally) and PG_BIN. Never accepts a connection URL.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import './acceptance/local-environment.mjs';
import { testStatusSchema } from './acceptance/status-schema.mjs';
import { testPlatformDailySchema } from './acceptance/platform-daily-schema.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { Pool } = createRequire(import.meta.url)('pg');
const temp = mkdtempSync(join(tmpdir(), 'webpulse-pg-'));
const dir = join(temp, 'data');
const password = randomBytes(32).toString('hex');
const host = '127.0.0.1';
const probe = createServer();
await new Promise((resolve) => probe.listen(0, host, resolve));
const { port } = probe.address();
await new Promise((resolve) => probe.close(resolve));
const pools = [];
const clientEndings = new Set();
function pool(database) {
  const db = new Pool({ database, host, port, password, user: 'postgres', ssl: false, max: 24 });
  // A pool can forget a removed client while its socket is still closing.
  db.on('connect', (client) => {
    const ended = new Promise((resolve) => client.once('end', resolve));
    clientEndings.add(ended);
    ended.then(() => clientEndings.delete(ended));
  });
  pools.push(db);
  return db;
}
const run = (exe, ...args) =>
  execFileSync(join(process.env.PG_BIN || '', exe), args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio: 'ignore',
  });
let started = false;
async function cleanup() {
  await Promise.all(pools.map((db) => db.end()));
  await Promise.all(clientEndings);
  if (started) run('pg_ctl', '-D', dir, '-m', 'fast', '-w', 'stop');
  rmSync(temp, { recursive: true, force: true });
}
test('disposable PostgreSQL', async (t) => {
  t.after(cleanup);
  const pwfile = join(temp, 'pw');
  writeFileSync(pwfile, password, { mode: 0o600 });
  run(
    'initdb',
    '-D',
    dir,
    '-U',
    'postgres',
    '-A',
    'scram-sha-256',
    '--pwfile=' + pwfile,
    '-E',
    'UTF8',
    '--locale=C',
  );
  // Debian defaults to /var/run/postgresql, which the CI runner cannot write.
  // This harness uses TCP loopback exclusively and needs no Unix socket.
  const options = '-h 127.0.0.1 -p ' + port + (process.platform === 'win32' ? '' : ' -c unix_socket_directories=');
  try {
    run('pg_ctl', '-D', dir, '-l', join(temp, 'log'), '-o', options, '-w', 'start');
  } catch (error) {
    const startup = readFileSync(join(temp, 'log'), 'utf8');
    console.error(startup.split('\n').filter(line => /FATAL|PANIC|ERROR/.test(line)).slice(-3).join('\n'));
    throw error;
  }
  started = true;
  const root = pool('postgres');
  const row = async (db, sql, ...args) => (await db.query(sql, args)).rows[0];
  console.log(await row(root, 'show server_version'));
  await root.query('create role anon; create role authenticated; create role service_role bypassrls');
  const read = (file) => readFileSync(new URL('../supabase/' + file, import.meta.url), 'utf8');
  const full = read('development_full_schema.sql');
  const legacyRepair = read('migrations/20261219101752_reconcile_legacy_accounting.sql');
  const community = pool('community'),
    cloud = pool('cloud'),
    upgrade = pool('upgrade');
  for (const [name, db] of Object.entries({ community, cloud, upgrade })) {
    await t.test(name + ' schema installation', async () => {
      await root.query('create database ' + name);
      await db.query(`
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as 'select null::uuid';
      create function auth.jwt() returns jsonb language sql as 'select null::jsonb';
      alter default privileges in schema public grant all on tables to service_role;
      alter default privileges in schema public grant all on sequences to service_role;
    `);
      const scripts =
        name === 'community'
          ? [read('community_core_schema.sql')]
          : name === 'cloud'
            ? [full]
            : [
                full.split('-- Phase 3: Dual-Deployment')[0],
                read('migrations/20261218000003_dual_deployment_and_promotions.sql'),
                read('migrations/20261218000004_phase35_integrity.sql'),
                read('migrations/20261218000005_checkout_quotes.sql'),
                read('migrations/20261218000006_promotion_reservations.sql'),
                read('migrations/20261218000007_cloud_admin.sql'),
                read('migrations/20261218000008_shared_project_discovery.sql'),
                read('migrations/20261218000009_atomic_project_access.sql'),
                // Simulate an installation that inherited broad grants before the upgrade.
                'grant all on users,user_sessions,projects,project_members,project_invitations,api_keys to anon,authenticated',
                read('migrations/20261219000001_server_access_permissions.sql'),
                legacyRepair,
                read('migrations/20261220070800_revoke_sessions_on_password_change.sql'),
                read('migrations/20261220180000_cloud_organizations.sql'),
                read('migrations/20261222060000_status_pages.sql'),
                read('migrations/20261222060100_status_monitors.sql'),
                read('migrations/20261222060200_status_operations.sql'),
                read('migrations/20261222060300_status_publication.sql'),
                read('migrations/20261222070000_status_worker.sql'),
                read('migrations/20261222070100_status_scheduler.sql'),
                read('migrations/20261222070200_status_check_history.sql'),
                read('migrations/20261222070300_status_detection.sql'),
                read('migrations/20261222070400_status_aggregates.sql'),
                read('migrations/20261222080000_status_website.sql'),
                read('migrations/20261222090000_status_delivery.sql'),
                read('migrations/20261222090100_status_consent.sql'),
                read('migrations/20261222090200_status_dispatch.sql'),
                read('migrations/20261222090300_status_delivery_admin.sql'),
                read('migrations/20261222090400_status_postmortem.sql'),
                read('migrations/20261222090500_status_domains.sql'),
                read('migrations/20261222090600_status_regions.sql'),
                read('migrations/20261222100000_platform_daily_monitoring.sql'),
                read('migrations/20261222100100_platform_daily_scheduler.sql'),
                read('migrations/20261222100200_platform_daily_history.sql'),
                read('migrations/20261222100300_platform_daily_alert_dispatch.sql'),
                read('migrations/20261222100400_platform_daily_review_fixes.sql'),
                read('migrations/20261223043500_platform_daily_gateway.sql'),
              ];
      for (const [i, sql] of scripts.entries()) {
        if (name === 'upgrade' && i === 1) {
          await db.query(`insert into users(email,plan) values ('existing@example.test','lite');
          insert into user_sessions(user_id,token_id,expires_at)
          select id,'existing-session',now()+interval '1 day' from users;
          insert into projects(user_id,owner_id,name,tracking_id) select id,id,'existing','trk_existing' from users;
          insert into usages(project_id,month,views) select id,'2026-11',37 from projects;`);
        }
        if (sql === legacyRepair) {
          // The original hosted tables predate the bootstrap. The RPCs install
          // successfully against these tables, but their first invocation fails.
          await db.query(`
            alter table projects drop column is_public_shared;
            drop table alpha_feature_usage;
            alter table plans drop column allowed_origins_limit;
            alter table counters drop column key;
            drop index idx_usages_project_month_unique;
            alter table usages drop column user_id, drop column count, drop column period;
            update usages set views=30;
            insert into usages(project_id,month,views) select id,'2026-11',7 from projects;
            insert into counters(project_id,count) select id,37 from projects;
          `);
          await assert.rejects(db.query(`select consume_monthly_event_quota_v2(
            user_id,id,'2026-11',100,'legacy-event',true) from projects`), { code: '42703' });
          await assert.rejects(db.query(`select create_project_with_quota(
            user_id,'another','trk_another',null,null,true) from projects`), { code: '42703' });
          // A late counter conflict must undo even the earlier usage consolidation.
          const extra = await row(db, 'insert into counters(project_id,count) select id,1 from projects returning id');
          await assert.rejects(db.query(legacyRepair), { code: '23505' });
          assert.deepEqual(await row(db, `select count(*)::int n, sum(views)::int total,
            to_regclass('public.usage_merge_history') as archive from usages`),
          { n: 2, total: 37, archive: null });
          await db.query('delete from counters where id=$1', [extra.id]);
        }
        try {
          await db.query(sql);
        } catch (error) {
          console.error(
            name,
            error.message,
            error.position,
            error.where,
            sql.slice(error.position - 40, Number(error.position) + 60),
          );
          throw error;
        }
      }
      await db.query(read('../scripts/acceptance/permissions.sql'));
      if (name === 'upgrade') {
        assert.equal((await row(db, `select relrowsecurity and
          has_table_privilege('service_role',oid,'INSERT') and
          not has_table_privilege('anon',oid,'SELECT,INSERT') as protected
          from pg_class where oid='public.alpha_feature_usage'::regclass`)).protected, true);
        assert.equal((await row(db, 'select count(*)::int n from usages')).n, 1);
        assert.deepEqual(await row(db, `select u.count, u.period, c.key, c.count as counter,
          u.user_id = p.user_id as correct_owner, p.is_public_shared
          from usages u join projects p on p.id=u.project_id join counters c on c.project_id=p.id`),
        { count: '37', period: '2026-11', key: 'visits', counter: '37', correct_owner: true, is_public_shared: false });
        assert.deepEqual(await row(db, `select count(*)::int n, sum((original_row->>'views')::int)::int total
          from usage_merge_history`), { n: 2, total: 37 });
        for (const role of ['anon', 'authenticated', 'service_role']) {
          assert.equal((await row(db, "select has_table_privilege($1,'usage_merge_history','SELECT') allowed", role)).allowed, false);
        }
        await assert.rejects(db.query(`insert into usages(project_id,month,views)
          select id,'2026-11',1 from projects`), { code: '23505' });
        const existing = await row(
          db,
          `select u.plan,s.token_id,x.views,u.custom_limits from users u
        join user_sessions s on s.user_id=u.id join projects p on p.user_id=u.id
        join usages x on x.project_id=p.id where u.email='existing@example.test'`,
        );
        assert.deepEqual(existing, {
          plan: 'lite',
          token_id: 'existing-session',
          views: '37',
          custom_limits: null,
        });
      }
    });
  }
  await testStatusSchema(t, { community, cloud, upgrade });
  await testPlatformDailySchema(t, { community, cloud, upgrade });
  await t.test('Cloud organization contracts match after upgrade and stay absent in Community', async () => {
    const catalog = async db => (await db.query(`
      select oid::regprocedure::text as signature, pg_get_functiondef(oid) as definition,
        has_function_privilege('service_role',oid,'EXECUTE') as service,
        has_function_privilege('anon',oid,'EXECUTE') as anon,
        has_function_privilege('authenticated',oid,'EXECUTE') as authenticated
      from pg_proc where pronamespace='public'::regnamespace
        and proname in ('list_organizations','manage_organization') order by proname
    `)).rows;
    assert.deepEqual(await catalog(community), []);
    for (const table of ['organizations','organization_members','organization_projects']) {
      assert.equal((await row(community, 'select to_regclass($1) as relation', 'public.' + table)).relation, null);
    }
    const installed = await catalog(cloud);
    assert.equal(installed.length, 2);
    assert.deepEqual(await catalog(upgrade), installed);
    for (const fn of installed) {
      assert.ok(fn.service && !fn.anon && !fn.authenticated, fn.signature);
    }
  });
  for (const [name, db] of Object.entries({ community, cloud, upgrade })) {
    await t.test(name + ' password change rolls back on failed revocation and preserves unrelated sessions', async () => {
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        await client.query(`INSERT INTO users(email,password_hash) VALUES ('change@example.test','old'), ('peer@example.test','old');
          INSERT INTO user_sessions(user_id,token_id,purpose,expires_at)
          SELECT id,email || purpose,purpose,now()+interval '1 hour' FROM users
          CROSS JOIN (VALUES ('session'),('password_reset')) AS kinds(purpose)
          WHERE email IN ('change@example.test','peer@example.test');
          CREATE FUNCTION pg_temp.reject_revoke() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'test revocation failure'; END $$;
          CREATE TRIGGER reject_revoke BEFORE UPDATE OF revoked_at ON user_sessions
            FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_revoke();
          SET LOCAL ROLE service_role;
          UPDATE users SET password_hash=password_hash WHERE email='change@example.test';
          SAVEPOINT guard`);
        const change = "UPDATE users SET password_hash='new' WHERE email='change@example.test'";
        await assert.rejects(client.query(change), /test revocation failure/);
        await client.query('ROLLBACK TO SAVEPOINT guard');
        assert.equal((await row(client, "SELECT password_hash FROM users WHERE email='change@example.test'")).password_hash, 'old');
        await client.query('RESET ROLE; DROP TRIGGER reject_revoke ON user_sessions; SET LOCAL ROLE service_role');
        assert.equal((await client.query(change)).rowCount, 1);
        const counts = await client.query(`SELECT email, count(revoked_at)::int revoked FROM user_sessions s
          JOIN users u ON u.id=s.user_id WHERE email IN ('change@example.test','peer@example.test')
          GROUP BY email ORDER BY email`);
        assert.deepEqual(counts.rows, [{email:'change@example.test',revoked:2},{email:'peer@example.test',revoked:0}]);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    });
  }
  const create = async (db, user, name, origins = null) =>
    (
      await row(
        db,
        'select create_project_with_quota($1,$2,$3,$4,null,false) result',
        user,
        name,
        'trk_' + name,
        origins,
      )
    ).result;
  const account = async (db, name) =>
    (await row(db, 'insert into users(email) values ($1) returning id', name + '@example.test')).id;
  const count = async (db, table) => (await row(db, 'select count(*)::int n from ' + table)).n;
  const ten = (fn) => Promise.all(Array.from({ length: 10 }, (_, i) => fn(i)));
  for (const [name, db] of Object.entries({ community, cloud, upgrade })) {
    const local = db === community;
    let user, project;
    await t.test(name + ' role boundary and backend table inventory', async () => {
      const tables = (
        await db.query(`select relname,relrowsecurity from pg_class
      where relnamespace='public'::regnamespace and relkind='r'`)
      ).rows;
      const names = tables.map((r) => r.relname);
      if (!local) {
        const { PLANS } = await import('../shared/constants/src/plans.js');
        for (const tier of Object.values(PLANS)) {
          const plan = await row(db, 'select * from plans where id=$1', tier.plan_id);
          for (const [column, key] of [
            ['max_projects', 'projects'],
            ['allowed_origins_limit', 'origins_per_project'],
            ['monthly_events', 'monthly_events'],
            ['retention_days', 'retention_days'],
            ['team_members_limit', 'team_members'],
          ]) {
            assert.equal(Number(plan[column]), tier.limits[key], tier.plan_id + ' ' + key);
          }
        }
      }
      for (const tbl of 'activity_logs alpha_feature_usage analytics_daily api_keys audit_logs counters events ingested_events notifications page_views project_invitations project_members project_origins project_settings project_tracking_ids projects sessions shared_reports usages user_sessions users visitors webhook_deliveries webhooks'.split(
        ' ',
      )) {
        assert.ok(names.includes(tbl), tbl);
      }
      for (const tbl of [
        'plans',
        'payments',
        'payment_orders',
        'admin_offers',
        'coupons',
        'coupon_redemptions',
        'capture_reconciliation',
      ]) {
        assert.equal(names.includes(tbl), !local);
      }
      if (local) {
        assert.deepEqual(
          tables.filter((r) => !r.relrowsecurity),
          [],
        );
        assert.equal(
          (await row(db, "select count(distinct tablename)::int n from pg_policies where schemaname='public'")).n,
          names.length,
        );
      }
      const client = await db.connect();
      try {
        for (const role of ['anon', 'authenticated']) {
          await client.query('set role ' + role);
          await assert.rejects(client.query('select * from users'), { code: '42501' });
          await assert.rejects(client.query("select create_project_with_quota(null,'x','y')"), { code: '42501' });
          const exposed = await client.query(`select proname from pg_proc where pronamespace='public'::regnamespace
          and proname in ('transition_project_invitation','rotate_project_api_key','list_accessible_projects','manage_promotion','reconcile_capture','confirm_capture_refund','coupon_has_capacity','apply_captured_payment_v2','create_project_with_quota','cleanup_expired_analytics_v2',
          'consume_monthly_event_quota_v2','regenerate_project_tracking_id','revoke_project_tracking_id',
          'record_dns_check','increment_project_counter','record_analytics_hit','entitlement_limit') and has_function_privilege(oid,'EXECUTE')`);
          assert.deepEqual(exposed.rows, []);
          await client.query('reset role');
        }
        await client.query('set role service_role');
        const atomic = await client.query(`select proname from pg_proc where pronamespace='public'::regnamespace
          and proname in ('transition_project_invitation','rotate_project_api_key')
          and has_function_privilege(oid,'EXECUTE') order by proname`);
        assert.deepEqual(atomic.rows.map(r => r.proname), ['rotate_project_api_key', 'transition_project_invitation']);
        user = await account(client, name);
        const seed = await create(client, user, 'initial_' + name, 'https://one.example,https://two.example');
        assert.equal(seed.allowed, true);
        project = seed.project.id;
        const discovered = (await row(client, 'select list_accessible_projects($1) items', user)).items;
        assert.deepEqual(discovered.map(p => [p.id, p.isOwner]), [[project, true]]);
        assert.equal(await count(client, 'project_origins'), 2);
        await client.query('reset role');
        // Even with a temporary table grant, RLS must keep private rows invisible.
        await client.query('begin');
        await client.query('grant select on users to anon, authenticated');
        for (const role of ['anon', 'authenticated']) {
          await client.query('set local role ' + role);
          assert.equal(await count(client, 'users'), 0);
          await client.query('reset role');
        }
        await client.query('rollback');
        await client.query('set role service_role');
        await client.query('select increment_project_counter($1)', [project]);
        assert.equal((await row(client, 'select count from counters where project_id=$1', project)).count, '1');
      } finally {
        await client.query('reset role');
        client.release();
      }
    });

    await t.test(name + ' account, settings, team, integrations, DNS and tracking alias writes', async () => {
      const member = await account(db, 'member');
      await db.query(
        `update users set is_verified=true, google_id='fixture', password_hash='fixture',
      otp_code=null,otp_expires_at=null,reset_token=null,reset_token_expires_at=null,linked_accounts='{}' where id=$1`,
        [member],
      );
      await db.query(
        `insert into user_sessions(user_id, token_id, user_agent, ip, expires_at)
      values ($1,'token','test','127.0.0.1',now()+interval '1 day')`,
        [member],
      );
      assert.equal(
        (await db.query("update user_sessions set revoked_at=now() where token_id='token'")).rowCount,
        1,
      );
      await db.query(
        `update project_settings set tracking_enabled=true,anonymize_ip=true,respect_dnt=true,session_timeout_minutes=20 where project_id=$1`,
        [project],
      );
      await db.query(
        `insert into project_invitations(project_id,invited_by,invited_email,token_hash)
      values ($1,$2,'member@example.test','hash')`,
        [project, user],
      );
      await db.query(
        `update project_invitations set status='accepted', responded_at=now() where token_hash='hash'`,
      );
      await db.query(`insert into project_members(project_id,user_id,role) values ($1,$2,'analyst')`, [
        project,
        member,
      ]);
      await db.query(
        `insert into api_keys(project_id,name,key_prefix,key_hash) values ($1,'key','test','fixture') returning expires_at`,
        [project],
      );
      const hook = await row(
        db,
        `insert into webhooks(project_id,user_id,url,secret_prefix,secret_hash)
      values ($1,$2,'https://example.test','test','fixture') returning id`,
        project,
        user,
      );
      await db.query(`insert into webhook_deliveries(webhook_id,project_id,event_type) values ($1,$2,'test')`, [
        hook.id,
        project,
      ]);
      await db.query("update project_origins set status='verified' where project_id=$1", [project]);
      await db.query("select record_dns_check(id,updated_at,'missing') from project_origins where project_id=$1", [
        project,
      ]);
      assert.equal(
        (await row(db, 'select count(*)::int n from project_origins where dns_missing_since is not null')).n,
        2,
      );
      const rotation = await row(
        db,
        "select * from regenerate_project_tracking_id($1,'trk_rotated1',$2)",
        project,
        user,
      );
      assert.equal(rotation.new_tracking_id, 'trk_rotated1');
      const revoked = await row(
        db,
        'select * from revoke_project_tracking_id($1,$2,$3)',
        project,
        rotation.previous_tracking_id,
        user,
      );
      assert.ok(revoked.revoked_at);
    });
    await t.test(name + ' rollback after final origin insert fails', async () => {
      const owner = await account(db, 'rollback');
      const tables = [
        'projects',
        'project_members',
        'project_settings',
        'counters',
        'project_tracking_ids',
        'project_origins',
      ];
      const snapshot = () => Promise.all(tables.map((tbl) => count(db, tbl)));
      const before = await snapshot();
      await db.query(
        "alter table project_origins add constraint fixture_error check (hostname <> 'reject.example')",
      );
      await assert.rejects(create(db, owner, 'rollback', 'https://reject.example'), { code: '23514' });
      assert.deepEqual(await snapshot(), before);
      await db.query('alter table project_origins drop constraint fixture_error');
    });
    await t.test(name + ' independent owners and concurrent project creation', async () => {
      const a = await account(db, 'a'),
        b = await account(db, 'b');
      if (local) {
        await db.query(
          `insert into projects(user_id,name,tracking_id)
        select $1, 'p'||i, 'trk_seed'||i from generate_series(1,500) i`,
          [a],
        );
        assert.equal((await create(db, a, 'beyond_enterprise')).allowed, true);
        return;
      }
      const [attempts, other] = await Promise.all([
        ten((i) => create(db, a, 'racing_' + i)),
        create(db, b, 'separate_owner'),
      ]);
      const winners = attempts.filter((r) => r.allowed);
      assert.equal(winners.length, 1);
      assert.equal(attempts.filter((r) => !r.allowed && r.code === 'PROJECT_LIMIT_REACHED').length, 9);
      assert.equal(other.allowed, true);
      assert.equal((await row(db, 'select count(*)::int n from projects where user_id=$1', a)).n, 1);
      await db.query('delete from projects where id=$1', [winners[0].project.id]);
      assert.equal((await create(db, a, 'replacement')).allowed, true);
      await db.query("update users set plan='enterprise' where id=$1", [a]);
      assert.equal((await create(db, a, 'enterprise')).limit, 500);
      await db.query(`update users set custom_limits='{"projects":2}' where id=$1`, [a]);
      assert.equal((await create(db, a, 'over_limit')).code, 'PROJECT_LIMIT_REACHED');
    });
    await t.test(name + ' concurrent event deduplication and exact usage', async () => {
      const event = async (key, limit) =>
        (
          await row(
            db,
            "select consume_monthly_event_quota_v2($1,$2,'2026-12',$3,$4,false) r",
            user,
            project,
            limit,
            key,
          )
        ).r;
      const results = await ten(() => event('same-id', 1));
      assert.equal(results.filter((r) => r.duplicate).length, 9);
      assert.equal(results.filter((r) => r.allowed && !r.duplicate).length, 1);
      assert.equal((await event('retry', 1)).allowed, local);
      assert.equal((await event('retry', 2)).duplicate, local);
      const distinct = await ten((i) => event('evt' + i, 12));
      assert.ok(distinct.every((r) => r.allowed && !r.duplicate));
      assert.deepEqual(await row(db, 'select views,count from usages where project_id=$1', project), {
        views: '12',
        count: '12',
      });
      assert.equal(await count(db, 'ingested_events'), 12);
    });
    await t.test(name + ' raw retention, UTC boundaries and preserved usage', async () => {
      const v = await row(
        db,
        `insert into visitors(project_id,user_id,session_id,user_agent,visitor_hash,browser_version,last_seen_at)
      values ($1,$2,'test','test','fixture','1',now()-interval '20 days') returning id`,
        project,
        user,
      );
      const session = await row(
        db,
        `insert into sessions(project_id,visitor_id,session_id,entry_page,exit_page,last_activity_at)
      values ($1,$2,'test','/','/',now()-interval '20 days') returning id`,
        project,
        v.id,
      );
      await db.query(
        `insert into events(project_id,visitor_id,session_id,event_name,page_path,occurred_at)
      values ($1,$2,$3,'open','/',now()-interval '20 days')`,
        [project, v.id, session.id],
      );
      await db.query(
        `insert into page_views(project_id,visitor_id,session_id,url,viewed_at)
      select $1,$2,$3,'/',now()-i*interval '1 day' from unnest(array[1,10,20]) i`,
        [project, v.id, session.id],
      );
      const clean = () => row(db, 'select cleanup_expired_analytics_v2(now(),$1) r', !local);
      if (local) {
        assert.equal((await clean()).r.page_views_deleted, 0);
        await db.query('update project_settings set retention_days=14 where project_id=$1', [project]);
      } else {
        await db.query(`update users set custom_limits='{"retention_days":14}' where id=$1`, [user]);
      }
      const { r } = await clean();
      for (const key of ['page_views_deleted', 'events_deleted', 'visitors_deleted', 'sessions_deleted'])
        assert.equal(r[key], 1, key);
      if (!local) {
        await db.query('update users set custom_limits=null where id=$1', [user]);
        assert.equal((await clean()).r.page_views_deleted, 1);
      }
      assert.equal(await count(db, 'page_views'), local ? 2 : 1);
      assert.equal(await count(db, 'usages'), db === upgrade ? 2 : 1);
    });
  }
  for (const [name, db] of Object.entries({ cloud, upgrade })) {
    await t.test(name + ' immutable quote, payment validation, idempotency and promotion limits', async () => {
      const buyer = await account(db, 'buyer'),
        other = await account(db, 'other');
      const order = async (id, user = buyer, coupon = null, offer = null) => {
        await db.query(
          `insert into payment_orders(provider_order_id,user_id,plan_id,gross_amount,discount_amount,final_amount,coupon_id,offer_id)
        values ($1,$2,'lite',199,$3,199-$3::numeric,$4,$5)`,
          [id, user, coupon || offer ? 20 : 0, coupon, offer],
        );
      };
      const pay = async (id, overrides = {}) => {
        const input = {
          user: buyer,
          plan: 'lite',
          amount: 199,
          gross: 199,
          discount: 0,
          payment: 'pay_' + id,
          order: id,
          currency: 'INR',
          status: 'captured',
          coupon: null,
          offer: null,
          ...overrides,
        };
        return (
          await row(
            db,
            'select apply_captured_payment_v2($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ok',
            ...Object.values(input),
          )
        ).ok;
      };
      await assert.rejects(pay('missing'), /Order mismatch/);
      await order('valid');
      await assert.rejects(db.query('update payment_orders set final_amount=1'), /Immutable/);
      for (const input of [
        { user: other },
        { plan: 'max' },
        { amount: 1 },
        { gross: 1 },
        { discount: 1 },
        { currency: 'USD' },
        { status: 'authorized' },
        { payment: '' },
      ]) {
        await assert.rejects(pay('valid', input), /Order mismatch/);
      }
      assert.equal(await count(db, 'payments'), 0);
      await order('cancelled');
      await db.query("update payment_orders set status='cancelled' where provider_order_id='cancelled'");
      await assert.rejects(pay('cancelled'), /not payable/);
      const settled = await ten(() => pay('valid'));
      assert.equal(settled.filter(Boolean).length, 1);
      assert.equal(settled.filter((v) => v === false).length, 9);
      await assert.rejects(pay('valid', { payment: 'different' }), /not payable/);
      assert.equal((await row(db, 'select plan from users where id=$1', buyer)).plan, 'lite');

      const { id: coupon } = await row(
        db,
        `insert into coupons(code,discount_type,discount_value,max_redemptions)
      values ('TEST','fixed_inr',20,2) returning id`,
      );
      const discount = { coupon, amount: 179, discount: 20 };
      for (const id of ['c1', 'c2']) await order(id, buyer, coupon);
      await assert.rejects(pay('c1', { ...discount, payment: 'pay_valid' }), { code: '23505' });
      assert.equal(await count(db, 'coupon_redemptions'), 0);
      assert.equal(await pay('c1', discount), true);
      await assert.rejects(pay('c2', discount), /Coupon unavailable/);
      const third = await account(db, 'third');
      await order('c3', other, coupon);
      await order('c4', third, coupon);
      const race = await Promise.allSettled([
        pay('c3', { ...discount, user: other }),
        pay('c4', { ...discount, user: third }),
      ]);
      assert.equal(race.filter((r) => r.value === true).length, 1);
      assert.match(race.find((r) => r.status === 'rejected').reason.message, /Coupon unavailable/);
      assert.equal(await count(db, 'coupon_redemptions'), 2);
      assert.equal((await row(db, 'select redemption_count from coupons')).redemption_count, 2);

      const { id: offer } = await row(
        db,
        `insert into admin_offers(user_id,plan_id,offer_type,discount_type,discount_value)
      values ($1,'lite','plan_discount','fixed_inr',20) returning id`,
        buyer,
      );
      const promo = { offer, amount: 179, discount: 20 };
      await order('foreign', other, null, offer);
      await assert.rejects(pay('foreign', { ...promo, user: other }), /Offer unavailable/);
      await order('offer', buyer, null, offer);
      await order('reuse', buyer, null, offer);
      await db.query("update admin_offers set expires_at=now()-interval '1 hour'");
      await assert.rejects(pay('offer', promo), /Offer unavailable/);
      await db.query('update admin_offers set expires_at=null');
      await db.query(
        "alter table payment_orders add constraint late_failure check (provider_order_id <> 'offer' or status <> 'paid')",
      );
      await assert.rejects(pay('offer', promo), { code: '23514' });
      assert.equal((await row(db, 'select status from admin_offers')).status, 'active');
      assert.equal(await count(db, 'payments'), 3);
      await db.query('alter table payment_orders drop constraint late_failure');
      assert.equal(await pay('offer', promo), true);
      await assert.rejects(pay('reuse', promo), /Offer unavailable/);
      assert.equal((await row(db, 'select status from admin_offers')).status, 'redeemed');
    });
  }
  await t.test('Community HTTP authentication backed by local PostgreSQL', async (t) => {
    Object.assign(process.env, {
      NODE_ENV: 'test',
      CLOUD_MODE: 'false',
      JWT_SECRET: 'local-only-secret',
      FRONTEND_URL: 'https://console.example.org',
      BACKEND_URL: 'https://api.example.org',
      SUPABASE_URL: 'http://127.0.0.1:1',
      SUPABASE_SERVICE_KEY: 'dummy',
      GOOGLE_CLIENT_ID: 'dummy-client',
      RESEND_API_KEY: 'dummy',
      BILLING_HOLD: 'true',
    });
    const { default: supabase } = await import('../packages/server/src/config/supabase.js');
    const { default: email } = await import('../packages/server/src/services/email.service.js');
    const { default: createApp } = await import('../packages/server/src/app.js');
    const errors = [];
    // Minimal query transport for the auth controllers. PostgreSQL performs every
    // projection, conditional mutation, constraint check and session lookup.
    t.mock.method(supabase, 'from', (table) => {
      const values = [],
        filters = [];
      const bind = (value) => '$' + values.push(value);
      const ident = (name) => {
        assert.match(name, /^[a-z_]+$/);
        return '"' + name + '"';
      };
      let operation,
        fields,
        one = false,
        limit = '';
      const query = {
        select(cols = '*') {
          fields =
            cols === '*'
              ? '*'
              : cols
                  .split(',')
                  .map((s) => ident(s.trim()))
                  .join(',');
          return this;
        },
        insert(record) {
          const entries = Object.entries(record).filter(([, v]) => v !== undefined);
          operation =
            'insert into ' +
            ident(table) +
            '(' +
            entries.map(([k]) => ident(k)) +
            ') values (' +
            entries.map(([, v]) => bind(v)) +
            ')';
          return this;
        },
        update(record) {
          operation =
            'update ' + ident(table) + ' set ' + Object.entries(record).map(([k, v]) => ident(k) + '=' + bind(v));
          return this;
        },
        eq(k, v) {
          filters.push(ident(k) + '=' + bind(v));
          return this;
        },
        gt(k, v) {
          filters.push(ident(k) + '>' + bind(v));
          return this;
        },
        ilike(k, v) {
          filters.push(ident(k) + ' ilike ' + bind(v));
          return this;
        },
        is(k, v) {
          assert.equal(v, null);
          filters.push(ident(k) + ' is null');
          return this;
        },
        limit(n) {
          limit = ' limit ' + bind(n);
          return this;
        },
        maybeSingle() {
          one = true;
          return this;
        },
        single() {
          one = true;
          return this;
        },
        then(resolve, reject) {
          const sql =
            (operation || 'select ' + fields + ' from ' + ident(table)) +
            (filters.length ? ' where ' + filters.join(' and ') : '') +
            limit +
            (operation && fields ? ' returning ' + fields : '');
          return community
            .query(sql, values)
            .then(({ rows }) => {
              if (one) assert.ok(rows.length <= 1);
              return { data: one ? (rows[0] ?? null) : rows };
            })
            .catch((error) => {
              errors.push(error.message);
              throw error;
            })
            .then(resolve, reject);
        },
      };
      return query;
    });
    let otp;
    let captureReset;
    const reset = new Promise((resolve) => {
      captureReset = resolve;
    });
    t.mock.method(email, 'sendVerificationEmail', async (_, code) => {
      otp = code;
      return true;
    });
    t.mock.method(email, 'sendPasswordResetEmail', async (_, link) => {
      captureReset(new URL(link));
      return true;
    });
    for (const method of ['sendNewLoginEmail', 'sendWelcomeEmail', 'sendPasswordChangedEmail']) {
      t.mock.method(email, method, async () => true);
    }
    const realFetch = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const { hostname } = new URL(url);
      if (hostname === 'oauth2.googleapis.com') return Response.json({ aud: 'dummy-client' });
      if (hostname === 'www.googleapis.com')
        return Response.json({ email: 'google@example.test', email_verified: true, sub: 'google-fixture' });
      assert.equal(hostname, '127.0.0.1');
      return realFetch(url, options);
    });
    const server = createApp().listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    async function call(path, body, status, token) {
      const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1/auth/' + path, {
        method: body ? 'POST' : 'GET',
        body: JSON.stringify(body),
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
      });
      assert.equal(res.status, status, path + ' ' + errors.join(','));
      return res.json();
    }
    const creds = { email: 'signup@example.test', password: 'example-password', name: 'Test' };
    await call('register', creds, 201);
    await call('login', creds, 403);
    const verified = await call('verify-email', { email: creds.email, code: otp }, 200);
    assert.equal(verified.user.plan, null);
    await call('verify-email', { email: creds.email, code: otp }, 400);
    const { token } = await call('login', creds, 200);
    assert.equal((await call('session', undefined, 200, token)).authenticated, true);
    t.mock.method(supabase, 'rpc', async (fn, args) => {
      assert.equal(fn, 'list_accessible_projects');
      return { data: (await row(community, 'select list_accessible_projects($1) items', args.p_user)).items };
    });
    const originator = await account(community, 'httpowner');
    const { id } = await row(community,
      "insert into projects(user_id,owner_id,name,tracking_id) values($1,$1,'Shared','trk_http_shared') returning id", originator);
    await community.query("insert into project_members(project_id,user_id,role,status) values($1,$2,'analyst','active')", [id, verified.user.id]);
    const getProjects = (suffix = '') => fetch('http://127.0.0.1:' + server.address().port + '/api/v1/projects' + suffix,
      { headers: { Authorization: 'Bearer ' + token } });
    assert.deepEqual((await (await getProjects()).json()).map(p => p.id), [id]);
    assert.equal((await (await getProjects('/' + id)).json()).memberRole, 'analyst');
    await community.query("delete from project_members where project_id=$1", [id]);
    assert.deepEqual(await (await getProjects()).json(), []);
    assert.equal((await getProjects('/' + id)).status, 404);
    await call('logout', {}, 200, token);
    assert.equal((await call('session', undefined, 200, token)).authenticated, false);
    await call('forgot-password', { email: creds.email }, 200);
    const url = await Promise.race([
      reset,
      new Promise((_, reject) => setTimeout(() => reject(new Error('No reset link')), 3000).unref()),
    ]);
    assert.equal(url.origin, 'https://console.example.org');
    const change = { token: url.searchParams.get('token'), password: 'replacement-password' };
    await call('reset-password', change, 200);
    await call('reset-password', change, 400);
    assert.equal((await call('session', undefined, 200, verified.token)).authenticated, false);
    await call('login', { ...creds, password: change.password }, 200);
    await call('google-login', { code: 'dummy', redirectUri: 'https://app.webpulseanalytics.tech/callback' }, 400);
    const google = await call('google-login', { token: 'fixture' }, 200);
    assert.equal(google.user.email, 'google@example.test');
    assert.equal((await call('google-login', { token: 'fixture' }, 200)).user.id, google.user.id);
    assert.deepEqual(errors, []);
  });
  for (const [name, db] of Object.entries({ community, cloud, upgrade })) {
    await t.test(name + ' concurrent raw ingestion, rollups, quota and transactional retry', async () => {
      const owner = await account(db, 'atomic');
      const { project } = await create(db, owner, 'atomic');
      const record = async (id, kind = 'pageview', eventName = 'purchase') => {
        const payload = {
          type: kind,
          eventName,
          path: '/',
          properties: { fixture: true },
          visitor: { session_id: 'atomic-session', page_url: 'https://example.test/', ip_address: '127.0.0.1' },
        };
        return (
          await row(
            db,
            "select record_analytics_hit($1,$2,'2026-12',99999,$3,false,$4) r",
            owner,
            project.id,
            id,
            payload,
          )
        ).r;
      };
      const results = await ten(() => record('same'));
      assert.equal(results.filter((r) => r.duplicate).length, 9);
      assert.equal(results.filter((r) => r.new_session).length, 1);
      assert.equal(results.find((r) => r.visitor).visitor.ip_address, undefined);
      await assert.rejects(record('retry', 'event', null), { code: '23502' });
      assert.equal((await record('retry', 'event')).duplicate, false);
      await ten((i) => record('unique' + i));
      assert.deepEqual(
        await row(db, 'select page_views,event_count from sessions where project_id=$1', project.id),
        { page_views: 11, event_count: 1 },
      );
      assert.deepEqual(
        await row(db, 'select page_views,events,sessions from analytics_daily where project_id=$1', project.id),
        { page_views: '11', events: '1', sessions: '1' },
      );
      for (const [table, expected] of [
        ['page_views', 11],
        ['events', 1],
        ['ingested_events', 12],
      ]) {
        assert.equal(
          (await row(db, 'select count(*)::int n from ' + table + ' where project_id=$1', project.id)).n,
          expected,
        );
      }
      assert.equal((await row(db, 'select views from usages where project_id=$1', project.id)).views, '12');
      assert.equal((await row(db, 'select count from counters where project_id=$1', project.id)).count, '12');
      if (db !== community) {
        await db.query(`update users set custom_limits='{"monthly_events":12}' where id=$1`, [owner]);
        assert.equal((await record('over')).allowed, false);
      }
    });
  }
  // Literal PostgREST projections and filters plus the dynamic session/profile and
  // mutation payloads. Check against live catalogs, including post-migration columns.
  const columns = {
    users:
      'id email password_hash name is_verified google_id avatar_url otp_code otp_expires_at reset_token reset_token_expires_at bio timezone language job_title notification_preferences linked_accounts storage_used storage_limit alpha_revoked alpha_flags created_at updated_at',
    user_sessions: 'id user_id token_id purpose user_agent ip created_at last_seen_at expires_at revoked_at',
    projects:
      'id user_id owner_id name tracking_id target_url allowed_origins environment description is_active is_pinned timezone notifications share_token archived_at created_at updated_at',
    project_settings:
      'project_id tracking_enabled anonymize_ip respect_dnt session_timeout_minutes retention_days updated_at',
    project_members: 'id user_id project_id role status created_at',
    project_invitations:
      'id project_id invited_by invited_email token_hash role status expires_at responded_at created_at',
    project_origins:
      'id project_id origin hostname status verification_method verification_token verified_at blocked_at last_checked_at dns_missing_since dns_next_check_at dns_enforced updated_at created_at',
    project_tracking_ids:
      'id project_id tracking_id status is_primary created_by created_at last_event_at revoked_by revoked_at',
    counters: 'project_id key count updated_at',
    usages: 'project_id user_id month period event_type count views updated_at',
    ingested_events: 'project_id month event_id created_at',
    visitors:
      'id project_id user_id session_id visitor_hash ip_address user_agent country country_name country_code region city device_type browser browser_version os operating_system operating_system_version language page_url referrer is_active created_at last_seen last_seen_at',
    sessions:
      'id project_id visitor_id session_id started_at ended_at last_activity_at duration_seconds page_views event_count entry_page exit_page referrer utm_source utm_medium utm_campaign device_type browser operating_system country_code created_at',
    page_views:
      'id project_id user_id visitor_id session_id path url page_url title referrer viewed_at created_at',
    events: 'id project_id visitor_id session_id event_name event_category page_path properties occurred_at',
    analytics_daily: 'id project_id date visitors sessions page_views events',
    shared_reports:
      'id project_id user_id month token_hash report_title range_key snapshot_data expires_at revoked_at created_at',
    api_keys: 'id project_id name key_prefix key_hash last_used_at expires_at revoked_at created_at',
    webhooks:
      'id project_id user_id url events secret_hash secret_prefix is_active last_triggered_at created_at updated_at',
    webhook_deliveries:
      'id webhook_id project_id event_type status attempt_count http_status error_message next_retry_at created_at',
    alpha_feature_usage: 'user_id feature_key metadata created_at',
    activity_logs:
      'id project_id user_id action details status ip_address session_id resource user_agent metadata created_at',
    audit_logs: 'id user_id action target metadata created_at',
    notifications: 'id user_id title message type is_read created_at',
  };
  for (const [name, db] of Object.entries({ community, cloud, upgrade })) {
    await t.test(name + ' column contract, relationship and shared snapshot', async () => {
      for (const [table, fields] of Object.entries(columns)) {
        await db.query('select ' + fields.split(' ').join(',') + ' from public.' + table + ' limit 0');
      }
      if (db !== community) {
        await db.query('select plan,custom_limits from users limit 0');
        await db.query(
          'select id,user_id,amount,plan_id,status,currency,provider_payment_id,provider_order_id,created_at from payments limit 0',
        );
        await db.query(
          'select id,name,price_inr,price_usd,max_projects,allowed_origins_limit,monthly_events,retention_days from plans limit 0',
        );
      }
      assert.equal(
        (
          await row(
            db,
            `select count(*)::int n from pg_constraint where conrelid='page_views'::regclass
      and confrelid='visitors'::regclass and contype='f'`,
          )
        ).n,
        1,
      );
      const snapshot = await row(
        db,
        `insert into shared_reports(project_id,user_id,month,token_hash,snapshot_data,expires_at)
      select id,user_id,'2026-12','test','{"hits":12}',now()+interval '1 day' from projects where name='atomic'
      returning snapshot_data`,
      );
      assert.equal(snapshot.snapshot_data.hits, 12);
    });
  }
  for (const [name, db] of Object.entries({ cloud, upgrade })) {
    await t.test(name + ' checkout preview, one-time binding and concurrent callback settlement', async () => {
      const user = await account(db, 'checkout');
      const other = await account(db, 'differentbuyer');
      const quote = async (code = null, offer = null, create = false, plan = 'pro') =>
        (await row(db, 'select quote_checkout($1,$2,$3,$4,$5) q', user, plan, code, offer, create)).q;
      const before = await count(db, 'payment_orders');
      await db.query(`insert into coupons(code,discount_type,discount_value,applicable_plans,max_redemptions,expires_at)
        values ('SAVE','percentage',12.5,array['pro'],3,null),('FULL','percentage',100,array['pro'],1,null),
        ('OLD','fixed_inr',20,array['pro'],2,now()),('GONE','fixed_inr',10,array['pro'],0,null)`);
      const offer = (
        await row(
          db,
          `insert into admin_offers(user_id,plan_id,offer_type,discount_type,discount_value)
        values ($1,'pro','plan_discount','fixed_inr',11.25) returning id`,
          user,
        )
      ).id;
      assert.equal((await quote()).finalAmount, 699);
      assert.equal((await quote(null, offer)).finalAmount, 687.75);
      await db.query('update admin_offers set user_id=$1 where id=$2', [other, offer]);
      await assert.rejects(quote(null, offer), /INVALID_OFFER/);
      for (const code of ['OLD', 'GONE', 'UNKNOWN'])
        await assert.rejects(quote(code, null, true), /INVALID_COUPON/);
      await assert.rejects(quote('FULL'), /INVALID_DISCOUNT/);
      await assert.rejects(quote('SAVE', offer), /INVALID_CHECKOUT/);
      await assert.rejects(quote('SAVE', null, true, 'max'), /COUPON_NOT_APPLICABLE/);
      const preview = await quote('SAVE');
      assert.deepEqual(preview, {
        intentId: null,
        planId: 'pro',
        currency: 'INR',
        grossAmount: 699,
        discountAmount: 87.38,
        finalAmount: 611.62,
      });
      assert.equal(await count(db, 'payment_orders'), before);
      const { intentId } = await quote('SAVE', null, true);
      const bind = (id) => db.query('update payment_orders set provider_order_id=$1 where id=$2', [id, intentId]);
      await assert.rejects(bind('invalid'), /Immutable/);
      await assert.rejects(
        db.query("update payment_orders set status='paid' where id=$1", [intentId]),
        /Immutable/,
      );
      await bind('order_demo');
      await assert.rejects(bind('order_again'), /Immutable/);
      const results = await ten(() =>
        row(
          db,
          `select apply_captured_payment_v2(user_id,plan_id,final_amount,gross_amount,discount_amount,
        'pay_demo',provider_order_id,currency,'captured',coupon_id,offer_id) ok from payment_orders where id=$1`,
          intentId,
        ),
      );
      assert.equal(results.filter((r) => r.ok).length, 1);
      await assert.rejects(quote('SAVE'), /INVALID_COUPON/);
      assert.equal((await row(db, "select redemption_count from coupons where code='SAVE'")).redemption_count, 1);
      assert.equal((await row(db, 'select plan from users where id=$1', user)).plan, 'pro');
      for (const role of ['anon', 'authenticated', 'service_role']) {
        assert.equal(
          (
            await row(
              db,
              "select has_function_privilege($1,'public.quote_checkout(uuid,text,text,uuid,boolean)','EXECUTE') ok",
              role,
            )
          ).ok,
          role === 'service_role',
        );
      }
    });
  }
  for (const [name, db] of Object.entries({ cloud, upgrade })) {
    const reserve = async (buyer, code, offer = null, create = true) =>
      (await row(db, "select quote_checkout($1,'lite',$2,$3,$4) q", buyer, code, offer, create)).q;
    const capture = async (buyer, receipt, suffix, paise = 17900, enabled = true) =>
      (
        await row(
          db,
          "select reconcile_capture($1,$2,$3,'INR','captured',$4,'lite',$5,$6) result",
          'pay_' + suffix,
          'order_' + suffix,
          paise,
          buyer,
          receipt,
          enabled,
        )
      ).result;
    const race = async (fn, reason) => {
      const results = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => fn(i)));
      const winners = results.filter((r) => r.status === 'fulfilled');
      assert.equal(winners.length, 1);
      for (const r of results) if (r.status === 'rejected') assert.match(r.reason.message, reason);
      return winners[0].value;
    };
    await t.test(name + ' concurrent coupon and offer holds, release and expiry', async () => {
      const buyers = await ten((i) => account(db, 'hold' + i));
      await db.query(`insert into coupons(code,discount_type,discount_value,max_redemptions)
        values ('LAST','fixed_inr',20,1),('ONCE','fixed_inr',20,20)`);
      await ten(() => reserve(buyers[0], 'LAST', null, false));
      const last = await race((i) => reserve(buyers[i], 'LAST'), /INVALID_COUPON/);
      assert.ok(last.reservedUntil);
      assert.equal((await row(db, "select redemption_count from coupons where code='LAST'")).redemption_count, 0);
      await assert.rejects(
        db.query('update payment_orders set reserved_until=now() where id=$1', [last.intentId]),
        /Immutable/,
      );
      await db.query("update payment_orders set status='failed' where id=$1", [last.intentId]);
      // An abandoned checkout whose hold has already lapsed.
      const old = await row(
        db,
        `insert into payment_orders(user_id,plan_id,gross_amount,discount_amount,final_amount,coupon_id,reserved_until)
        select $1,'lite',199,20,179,id,now()-interval '1 second' from coupons where code='LAST' returning id`,
        buyers[0],
      );
      const held = await reserve(buyers[1], 'LAST');
      assert.equal(await capture(buyers[0], old.id, 'late'), 'review');
      assert.equal(
        (await row(db, "select reason from capture_reconciliation where provider_payment_id='pay_late'")).reason,
        'promotion_unavailable',
      );
      await db.query("update payment_orders set status='cancelled' where id=$1", [held.intentId]);
      assert.equal(await capture(buyers[0], old.id, 'late'), 'applied');
      await assert.rejects(reserve(buyers[2], 'LAST'), /INVALID_COUPON/);
      await race(() => reserve(buyers[0], 'ONCE'), /INVALID_COUPON/);
      await reserve(buyers[1], 'ONCE');
      const offer = await row(
        db,
        `insert into admin_offers(user_id,plan_id,offer_type,discount_type,discount_value)
        values ($1,'lite','plan_discount','fixed_inr',20) returning id`,
        buyers[2],
      );
      const quote = await race(() => reserve(buyers[2], null, offer.id), /INVALID_OFFER/);
      await db.query("update admin_offers set status='revoked' where id=$1", [offer.id]);
      assert.equal(await capture(buyers[2], quote.intentId, 'revoked'), 'review');
      assert.equal((await row(db, 'select plan from users where id=$1', buyers[2])).plan, 'nano');
      const refund = (amount) =>
        row(db, "select confirm_capture_refund('pay_revoked','order_revoked',$1,'refund_test') ok", amount);
      await assert.rejects(refund(1), /mismatch/);
      assert.equal((await refund(17900)).ok, true);
      assert.equal((await refund(17900)).ok, false);
      assert.equal(
        (await row(db, 'select status from payment_orders where id=$1', quote.intentId)).status,
        'cancelled',
      );
      assert.equal(await capture(buyers[2], quote.intentId, 'revoked'), 'refunded');
    });
    await t.test(name + ' durable capture retry, evidence binding, rollback and replay', async () => {
      const buyer = await account(db, 'recover');
      await db.query(
        "insert into coupons(code,discount_type,discount_value,max_redemptions) values ('RETRY','fixed_inr',20,1)",
      );
      const { intentId } = await reserve(buyer, 'RETRY');
      assert.equal(await capture(buyer, 'unknown', 'missing'), 'review');
      assert.equal(await capture(buyer, intentId, 'wrong', 200), 'review');
      assert.equal(await capture(buyer, intentId, 'recover', 17900, false), 'review');
      await db.query(
        "alter table payment_orders add constraint fail_settle check (provider_order_id <> 'order_recover' or status <> 'paid')",
      );
      assert.equal(await capture(buyer, intentId, 'recover'), 'retry');
      const item = () =>
        row(
          db,
          "select state,reason,attempts from capture_reconciliation where provider_payment_id='pay_recover'",
        );
      assert.deepEqual(await item(), { state: 'retry', reason: 'settlement_failed', attempts: 2 });
      const sales = () => row(db, "select redemption_count from coupons where code='RETRY'");
      assert.equal((await sales()).redemption_count, 0);
      assert.equal((await row(db, 'select plan from users where id=$1', buyer)).plan, 'nano');
      await db.query('alter table payment_orders drop constraint fail_settle');
      const outcomes = await ten(() => capture(buyer, intentId, 'recover'));
      assert.equal(outcomes.filter((x) => x === 'applied').length, 1);
      assert.equal(outcomes.filter((x) => x === 'duplicate').length, 9);
      assert.equal((await sales()).redemption_count, 1);
      assert.deepEqual(await item(), { state: 'settled', reason: null, attempts: 3 });
      assert.equal(
        (await row(db, 'select provider_order_id from payment_orders where id=$1', intentId)).provider_order_id,
        'order_recover',
      );
      await assert.rejects(capture(buyer, intentId, 'recover', 100), /evidence mismatch/);
      await assert.rejects(
        db.query("select confirm_capture_refund('pay_recover','order_recover',17900,'refund_other')"),
        /mismatch/,
      );
    });
  }
  for (const [name, db] of Object.entries({ cloud, upgrade })) {
    await t.test(name + ' platform admin, targeted claims and atomic audit', async () => {
      const admin = await account(db, 'platform'),
        buyer = await account(db, 'recipient');
      const run = async (actor, action, id, data = {}) =>
        (await row(db, 'select manage_promotion($1,$2,$3,$4) id', actor, action, id, data)).id;
      const make = () => run(admin, 'offer.create', buyer, { planId: 'pro', offerType: 'complimentary_upgrade' });
      await assert.rejects(make(), /Admin required/);
      await db.query("update users set role='admin' where id=$1", [admin]);
      const offer = await make();
      await assert.rejects(run(admin, 'claim', offer), /Offer unavailable/);
      const results = await Promise.allSettled(Array.from({ length: 10 }, () => run(buyer, 'claim', offer)));
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      assert.equal((await row(db, 'select plan from users where id=$1', buyer)).plan, 'pro');
      await assert.rejects(run(buyer, 'claim', await make()), /Offer unavailable/);
      const coupon = await run(admin, 'coupon.create', null, {
        code: 'ADMIN',
        plans: ['pro'],
        discountType: 'percentage',
        discountValue: 15,
        perUserLimit: 1,
      });
      await run(admin, 'coupon.toggle', coupon, { active: false });
      await assert.rejects(
        db.query("select quote_checkout($1,'pro','ADMIN',null,false)", [buyer]),
        /INVALID_COUPON/,
      );
      const revoked = await make();
      await run(admin, 'offer.revoke', revoked);
      await assert.rejects(run(buyer, 'claim', revoked), /Offer unavailable/);
      await run(admin, 'limits.update', buyer, { projects: 10 });
      await db.query(
        "alter table audit_logs add constraint fail_audit check (action <> 'billing.limits.update') not valid",
      );
      await assert.rejects(run(admin, 'limits.update', buyer, { projects: 20 }), { code: '23514' });
      await db.query('alter table audit_logs drop constraint fail_audit');
      assert.equal(
        (await row(db, 'select custom_limits from users where id=$1', buyer)).custom_limits.projects,
        10,
      );
      assert.equal(
        (
          await row(
            db,
            "select count(*)::int n from audit_logs where action='billing.claim' and user_id=$1",
            buyer,
          )
        ).n,
        1,
      );
    });
  }

  for (const [name, db] of Object.entries({ community, cloud, upgrade })) {
    await t.test(name + ' discovers active shares once and isolates owner fields', async () => {
      const buyer = await account(db, 'discover');
      const other = await account(db, 'originator');
      const list = async () => (await row(db, 'select list_accessible_projects($1) items', buyer)).items;
      assert.deepEqual(await list(), []);
      const create = async (user, tracking) => (await row(db,
        "insert into projects(user_id,owner_id,name,tracking_id,is_pinned,share_token) values($1,$1,'Twin',$2,true,'private') returning id", user, tracking)).id;
      const own = await create(buyer, 'trk_discown');
      const shared = await create(other, 'trk_discshare');
      await db.query("insert into project_members(project_id,user_id,role,status) values($1,$3,'owner','active'),($2,$3,'viewer','active')", [own,shared,buyer]);
      const items = await list();
      assert.equal(items.length, 2);
      assert.equal(items.find(p => p.id === own).memberRole, 'owner');
      const item = items.find(p => p.id === shared);
      assert.equal(item.memberRole, 'viewer');
      assert.equal(item.isOwner, false);
      assert.equal(item.is_pinned, false);
      for (const field of ['user_id','owner_id','notifications','share_token']) assert.equal(field in item, false);
      await db.query("update project_members set role='owner' where project_id=$1", [shared]);
      assert.deepEqual((await list()).map(p => p.id), [own]);
      await db.query("update project_members set role='viewer', status='revoked' where project_id=$1", [shared]);
      assert.deepEqual((await list()).map(p => p.id), [own]);
    });
  }
});
