// Real PostgreSQL backup & restore verification for Community and Cloud editions.
// Requires PG_BIN with initdb, pg_ctl, pg_dump, pg_restore, and pg module via NODE_PATH.
// Uses only isolated disposable local databases and synthetic data.
import './acceptance/local-environment.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { contact } from '../packages/status-worker/src/delivery/contact.js';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { Pool } = createRequire(import.meta.url)('pg');
const HOST = '127.0.0.1';
const PG_BIN = process.env.PG_BIN || '';

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, HOST, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function runPg(exe, args, envExtra = {}) {
  return execFileSync(join(PG_BIN, exe), args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio: exe === 'pg_ctl' ? 'ignore' : ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...envExtra },
  });
}

async function snapshotSchema(pool, isCloud) {
  const tablesRes = await pool.query(`
    SELECT relname, relrowsecurity
    FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
    ORDER BY relname
  `);
  const rowCounts = {};
  for (const row of tablesRes.rows) {
    const c = await pool.query(`SELECT count(*)::int AS n FROM public."${row.relname}"`);
    rowCounts[row.relname] = c.rows[0].n;
  }
  const constraints = (await pool.query(`
    SELECT conname, contype, conrelid::regclass::text AS tbl
    FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
    ORDER BY tbl, conname
  `)).rows;
  const indexes = (await pool.query(`
    SELECT tablename, indexname
    FROM pg_indexes
    WHERE schemaname = 'public'
    ORDER BY tablename, indexname
  `)).rows;
  const policies = (await pool.query(`
    SELECT tablename, policyname, cmd
    FROM pg_policies
    WHERE schemaname = 'public'
    ORDER BY tablename, policyname
  `)).rows;
  const grants = (await pool.query(`
    SELECT table_name, grantee, privilege_type
    FROM information_schema.role_table_grants
    WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated', 'service_role')
    ORDER BY table_name, grantee, privilege_type
  `)).rows;
  const ownership = (await pool.query(`
    SELECT name, user_id, owner_id FROM public.projects ORDER BY name
  `)).rows;
  const members = (await pool.query(`
    SELECT p.name, pm.role, pm.status, u.email
    FROM public.project_members pm
    JOIN public.projects p ON p.id = pm.project_id
    JOIN public.users u ON u.id = pm.user_id
    ORDER BY p.name, u.email
  `)).rows;
  const usages = (await pool.query(`
    SELECT coalesce(sum(views), 0)::int AS views, coalesce(sum(count), 0)::int AS count
    FROM public.usages
  `)).rows[0];
  const events = (await pool.query(`SELECT count(*)::int AS n FROM public.events`)).rows[0].n;
  const pageViews = (await pool.query(`SELECT count(*)::int AS n FROM public.page_views`)).rows[0].n;
  const payments = isCloud
    ? (await pool.query(`SELECT provider_payment_id, plan_id, amount::text, status FROM public.payments ORDER BY provider_payment_id`)).rows
    : [];
  const orders = isCloud
    ? (await pool.query(`SELECT provider_order_id, plan_id, final_amount::text, status FROM public.payment_orders ORDER BY provider_order_id`)).rows
    : [];
  return {
    rls: tablesRes.rows,
    rowCounts,
    constraints,
    indexes,
    policies,
    grants,
    ownership,
    members,
    usages,
    events,
    pageViews,
    payments,
    orders,
  };
}

test('PostgreSQL backup and restore preserves data, schema, RLS, grants and runtime behavior for both editions', async (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'wp-backup-restore-'));
  const dataDir = join(temp, 'data');
  const pwFile = join(temp, 'pw');
  const password = randomBytes(24).toString('hex');
  const port = await freePort();
  const pools = [];
  const makePool = (database) => {
    const p = new Pool({ host: HOST, port, user: 'postgres', password, database, ssl: false, max: 10 });
    pools.push(p);
    return p;
  };
  let started = false;
  t.after(async () => {
    await Promise.all(pools.map((p) => p.end().catch(() => {})));
    if (started) {
      try {
        runPg('pg_ctl', ['-D', dataDir, '-m', 'fast', '-w', 'stop']);
      } catch {
        // best effort
      }
    }
    rmSync(temp, { recursive: true, force: true });
  });

  writeFileSync(pwFile, password, { mode: 0o600 });
  runPg('initdb', ['-D', dataDir, '-U', 'postgres', '-A', 'scram-sha-256', `--pwfile=${pwFile}`, '-E', 'UTF8', '--locale=C']);
  const opts = `-h ${HOST} -p ${port}${process.platform === 'win32' ? '' : ' -c unix_socket_directories='}`;
  runPg('pg_ctl', ['-D', dataDir, '-l', join(temp, 'pg.log'), '-o', opts, '-w', 'start']);
  started = true;

  const root = makePool('postgres');
  await root.query('CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;');
  const readSql = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

  for (const edition of ['community', 'cloud']) {
    const isCloud = edition === 'cloud';
    const srcName = `${edition}_src`;
    const dstName = `${edition}_dst`;
    const dumpPath = join(temp, `${edition}.dump`);

    await t.test(`${edition} backup, restore, diff and live query verification`, async () => {
      await root.query(`CREATE DATABASE ${srcName}`);
      await root.query(`CREATE DATABASE ${dstName}`);
      const src = makePool(srcName);
      const dst = makePool(dstName);

      // Install auth shim & schema
      const shim = `
        CREATE SCHEMA IF NOT EXISTS auth;
        CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY);
        CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT null::uuid';
        CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS 'SELECT null::jsonb';
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
      `;
      await src.query(shim);
      await src.query(readSql(isCloud ? '../supabase/development_full_schema.sql' : '../supabase/community_core_schema.sql'));
      await src.query(readSql('./acceptance/permissions.sql'));
      await src.query(`
        GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
        GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
        GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
        GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
        ${isCloud ? 'REVOKE ALL ON status_subscribers, status_notifications FROM service_role;' : ''}
      `);

      // Seed synthetic data
      const owner = (await src.query(
        isCloud
          ? `INSERT INTO public.users(email, name, password_hash, is_verified, plan)
             VALUES ($1, 'Owner', 'hash_fixture_owner', true, 'pro') RETURNING id`
          : `INSERT INTO public.users(email, name, password_hash, is_verified)
             VALUES ($1, 'Owner', 'hash_fixture_owner', true) RETURNING id`,
        [`owner-${edition}@example.test`]
      )).rows[0].id;
      const member = (await src.query(
        isCloud
          ? `INSERT INTO public.users(email, name, password_hash, is_verified, plan)
             VALUES ($1, 'Member', 'hash_fixture_member', true, 'nano') RETURNING id`
          : `INSERT INTO public.users(email, name, password_hash, is_verified)
             VALUES ($1, 'Member', 'hash_fixture_member', true) RETURNING id`,
        [`member-${edition}@example.test`]
      )).rows[0].id;
      await src.query(
        `INSERT INTO public.user_sessions(user_id, token_id, user_agent, ip, expires_at)
         VALUES ($1, $2, 'backup-test', '127.0.0.1', now() + interval '1 day')`,
        [owner, `sess_${edition}_1`]
      );
      const created = (await src.query(
        `SELECT public.create_project_with_quota($1, $2, $3, 'https://example.test', null, $4) AS r`,
        [owner, `proj_${edition}`, `trk_${edition}_1`, isCloud]
      )).rows[0].r;
      assert.equal(created.allowed, true);
      const projectId = created.project.id;
      await src.query(
        `INSERT INTO public.project_members(project_id, user_id, role, status) VALUES ($1, $2, 'analyst', 'active')`,
        [projectId, member]
      );
      // Record historical hits + usage
      for (let i = 1; i <= 3; i += 1) {
        await src.query(
          `SELECT public.record_analytics_hit($1, $2, '2026-12', 100000, $3, $4, $5)`,
          [
            owner,
            projectId,
            `evt_hist_${edition}_${i}`,
            isCloud,
            JSON.stringify({
              type: i === 3 ? 'event' : 'pageview',
              eventName: 'signup_click',
              path: `/page-${i}`,
              properties: { fixture: true },
              visitor: { session_id: `vs_${edition}`, page_url: `https://example.test/page-${i}`, ip_address: '127.0.0.1' },
            }),
          ]
        );
      }
      if (isCloud) {
        await src.query(
          `INSERT INTO public.payment_orders(provider_order_id, user_id, plan_id, gross_amount, discount_amount, final_amount, status)
           VALUES ('order_backup_1', $1, 'pro', 499, 0, 499, 'paid')`,
          [owner]
        );
        await src.query(
          `INSERT INTO public.payments(user_id, provider_order_id, provider_payment_id, plan_id, amount, gross_amount, discount_amount, currency, status)
           VALUES ($1, 'order_backup_1', 'pay_backup_1', 'pro', 499, 499, 0, 'INR', 'paid')`,
          [owner]
        );
      }

      const key = randomBytes(32);
      const tokens = [];
      if (isCloud) {
        await src.query(`UPDATE users SET custom_limits='{"features":{"status_pages":true}}' WHERE id=$1`, [owner]);
        const org = randomUUID();
        await src.query("INSERT INTO organizations(id,name,owner_id) VALUES ($1,'Restore',$2)", [org,owner]);
        await src.query("INSERT INTO status_pages(organization_id,name,slug,published,subscriptions) VALUES ($1,'Restore','restore-test',true,true)", [org]);
        for (const n of [1,2]) {
          const generation = randomUUID(), iv = randomBytes(12);
          const cipher = createCipheriv('aes-256-gcm', key, iv);
          cipher.setAAD(Buffer.from('email:' + generation));
          const verify = randomBytes(32).toString('base64url');
          const digest = (value) => createHash('sha256').update(value).digest('hex');
          const bytes = Buffer.concat([cipher.update(JSON.stringify({address:'restore'+n+'@example.test',verify})),cipher.final()]);
          const envelope = Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64');
          await src.query("SELECT status_consent('restore-test','subscribe',$1)", [{
            generation,envelope,masked:'r***',addressKey:generation,verify:digest(verify),
            unsubscribe:digest(randomBytes(32)),updates:true,maintenance:true,
          }]);
          tokens.push(verify);
        }
        await src.query("SELECT wp_status.take_delivery(false)");
        await src.query("UPDATE status_notifications SET lease_until=now()-interval '1 second' WHERE state='sending'");
      }
      const journal = async (pool) => (await pool.query('SELECT n.id,n.state,n.subscriber_id,n.generation,n.channel,s.envelope,s.verify_digest FROM status_notifications n JOIN status_subscribers s ON s.id=n.subscriber_id ORDER BY n.created_at')).rows;
      const jobs = isCloud ? await journal(src) : [];
      const before = await snapshotSchema(src, isCloud);

      // Actual backup with pg_dump -Fc
      runPg('pg_dump', ['-h', HOST, '-p', String(port), '-U', 'postgres', '-Fc', '-f', dumpPath, srcName], { PGPASSWORD: password });
      const dumpStat = statSync(dumpPath);
      assert.ok(dumpStat.size > 1000, `Expected non-empty backup dump, got ${dumpStat.size} bytes`);

      // Actual restore with pg_restore into separate database
      runPg('pg_restore', ['-h', HOST, '-p', String(port), '-U', 'postgres', '-d', dstName, '--no-owner', '--exit-on-error', dumpPath], { PGPASSWORD: password });

      const after = await snapshotSchema(dst, isCloud);
      assert.deepEqual(after, before, `${edition} snapshot mismatch after restore`);
      if (isCloud) {
        await dst.query(readSql('./acceptance/permissions.sql'));
        assert.equal(jobs.length,2);
        assert.deepEqual(await journal(dst),jobs);
        const {job} = (await dst.query('SELECT wp_status.take_delivery(false) job')).rows[0];
        assert.equal(job.id,jobs[1].id);
        assert.equal((await journal(dst))[0].state,'review');
        const recovered = contact(jobs[1],key.toString('hex'));
        assert.ok(recovered.verify === tokens[1]);
        await dst.query("SELECT status_consent('restore-test','verify',$1)", [{digest:jobs[1].verify_digest}]);
        assert.equal((await dst.query('SELECT count(*)::int n FROM status_subscribers WHERE verified_at IS NOT NULL')).rows[0].n,1);
      }

      // Post-restore live verification: login session lookup, project discovery, new event + usage increment, permission isolation
      const restoredSess = (await dst.query(`SELECT user_id, revoked_at FROM public.user_sessions WHERE token_id = $1`, [`sess_${edition}_1`])).rows[0];
      assert.equal(restoredSess.user_id, owner);
      assert.equal(restoredSess.revoked_at, null);

      const accessible = (await dst.query(`SELECT public.list_accessible_projects($1) AS items`, [member])).rows[0].items;
      assert.deepEqual(accessible.map((p) => p.id), [projectId]);

      const newHit = (await dst.query(
        `SELECT public.record_analytics_hit($1, $2, '2026-12', 100000, $3, $4, $5) AS r`,
        [
          owner,
          projectId,
          `evt_post_restore_${edition}`,
          isCloud,
          JSON.stringify({
            type: 'pageview',
            path: '/after-restore',
            visitor: { session_id: `vs_post_${edition}`, page_url: 'https://example.test/after-restore', ip_address: '127.0.0.1' },
          }),
        ]
      )).rows[0].r;
      assert.equal(newHit.allowed, true);

      const postUsage = (await dst.query(`SELECT views, count FROM public.usages WHERE project_id = $1`, [projectId])).rows[0];
      assert.equal(Number(postUsage.views), before.usages.views + 1);
      assert.equal(Number(postUsage.count), before.usages.count + 1);

      // Exercise the restored trigger only after proving restore preserved the session.
      await dst.query('UPDATE public.users SET password_hash=$1 WHERE id=$2', [randomBytes(32).toString('hex'), owner]);
      const revoked = await dst.query(
        'SELECT revoked_at IS NOT NULL AS revoked FROM public.user_sessions WHERE token_id=$1',
        [`sess_${edition}_1`],
      );
      assert.deepEqual(revoked.rows, [{ revoked: true }]);

      // Verify anon/authenticated cannot read users table after restore
      const c = await dst.connect();
      try {
        await c.query('SET ROLE anon');
        await assert.rejects(c.query('SELECT * FROM public.users'), { code: '42501' });
        await c.query('RESET ROLE');
        await c.query('SET ROLE authenticated');
        await assert.rejects(c.query('SELECT * FROM public.users'), { code: '42501' });
      } finally {
        await c.query('RESET ROLE');
        c.release();
      }
    });
  }
});
