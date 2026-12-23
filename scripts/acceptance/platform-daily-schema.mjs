import assert from 'node:assert/strict';

export async function testPlatformDailySchema(t, { community, cloud, upgrade }) {
  const tables = async (db) =>
    (
      await db.query(`
        select table_name, column_name, data_type, is_nullable, column_default
        from information_schema.columns
        where table_schema = 'public' and starts_with(table_name, 'platform_')
        order by table_name, ordinal_position
      `)
    ).rows;
  const procs = async (db) =>
    (
      await db.query(`
        select proname, pg_get_functiondef(oid) as definition, proacl::text as acl
        from pg_proc
        where pronamespace = 'wp_platform'::regnamespace
        order by proname
      `)
    ).rows;

  // Community edition must have zero platform monitoring objects.
  assert.deepEqual(await tables(community), []);
  const communitySchema = await community.query(
    "select nspname from pg_namespace where nspname = 'wp_platform'",
  );
  assert.equal(communitySchema.rowCount, 0);

  // Fresh Cloud and upgraded Cloud must match identically.
  assert.deepEqual(await tables(cloud), await tables(upgrade));
  assert.deepEqual(await procs(cloud), await procs(upgrade));

  for (const sql of [
    "select tablename, indexdef from pg_indexes where schemaname = 'public' and starts_with(tablename, 'platform_') order by indexdef",
    "select tablename, policyname, roles, cmd, qual, with_check from pg_policies where schemaname = 'public' and starts_with(tablename, 'platform_') order by tablename, policyname",
    "select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace and starts_with(relname, 'platform_')) order by conname",
  ]) {
    assert.deepEqual((await cloud.query(sql)).rows, (await upgrade.query(sql)).rows);
  }

  for (const [edition, db] of Object.entries({ cloud, upgrade })) {
    await t.test(edition + ' platform daily monitoring RLS, leases, rollover and pruning', async () => {
      const owner = await db.connect();
      const mon = await db.connect();
      const peer = await db.connect();

      try {
        // Confirm all 5 tables have RLS enabled.
        const rls = await owner.query(`
          select relname, relrowsecurity
          from pg_class
          where relnamespace = 'public'::regnamespace and relkind = 'r' and starts_with(relname, 'platform_')
          order by relname
        `);
        assert.equal(rls.rows.length, 6);
        for (const row of rls.rows) {
          assert.equal(row.relrowsecurity, true, `RLS must be enabled on ${row.relname}`);
        }

        // Default seed contains 6 safe public targets, all disabled.
        const services = (
          await owner.query('select id, enabled, enrolled_date from public.platform_daily_services order by id')
        ).rows;
        assert.deepEqual(
          services.map((s) => s.id),
          ['api', 'cdn', 'docs', 'marketing', 'v1', 'v2'],
        );
        assert.ok(services.every((s) => s.enabled === false && s.enrolled_date === null));

        // Capture existing customer row counts to prove zero mutation.
        const beforeCustomer = (
          await owner.query(`
            select
              (select count(*)::int from public.users) as users,
              (select count(*)::int from public.projects) as projects,
              (select count(*)::int from public.status_pages) as status_pages
          `)
        ).rows[0];

        // Only the scoped adapter is callable with a matching server credential.
        await owner.query(`insert into wp_platform.gateway_keys values
          ('history',sha256(convert_to(repeat('h',64),'UTF8'))),
          ('monitor',sha256(convert_to(repeat('m',64),'UTF8')))`);
        await mon.query('set role anon');
        const gateway = (action) => mon.query("select public.platform_daily_gateway($1,'{}') as result", [action]);
        const setKey = (key) => mon.query(
          "select set_config('request.headers',json_build_object('x-wp-daily-key',repeat($1::text,64))::text,false)", [key],
        );
        await assert.rejects(gateway('history'), { code: '42501' });
        await setKey('h');
        assert.equal((await gateway('history')).rows[0].result.enabled, false);
        await assert.rejects(gateway('acquire_run'), { code: '42501' });
        await setKey('m');
        await assert.rejects(gateway('history'), { code: '42501' });
        await assert.rejects(gateway('set_monitoring_enabled'), { code: 'PT400' });
        assert.equal((await gateway('check_run_allowance')).rows[0].result.allowed, false);
        await mon.query("reset role; reset request.headers");
        await owner.query('delete from wp_platform.gateway_keys');

        // Public/browser roles denied direct access and private function execution.
        for (const role of ['anon', 'authenticated']) {
          await mon.query('set role ' + role);
          for (const tab of [
            'platform_daily_services',
            'platform_daily_runs',
            'platform_daily_checks',
            'platform_alert_state',
            'platform_alert_outbox',
          ]) {
            await assert.rejects(mon.query(`select * from public.${tab}`), { code: '42501' });
          }
          await assert.rejects(
            mon.query("select wp_platform.ist_date('2026-12-31T18:30:00Z'::timestamptz)"),
            { code: '42501' },
          );
          await assert.rejects(
            mon.query("select wp_platform.acquire_run('2026-12-31T18:30:00Z'::timestamptz)"),
            { code: '42501' },
          );
          await mon.query('reset role');
        }

        // service_role can read services/checks only; no writes, no private tables, no wp_platform RPCs.
        await mon.query('set role service_role');
        assert.equal((await mon.query('select count(*)::int n from public.platform_daily_services')).rows[0].n, 6);
        assert.equal((await mon.query('select count(*)::int n from public.platform_daily_checks')).rows[0].n, 0);
        await assert.rejects(
          mon.query("insert into public.platform_daily_services(id, name) values ('bad', 'Bad')"),
          { code: '42501' },
        );
        for (const tab of ['platform_daily_runs', 'platform_alert_state', 'platform_alert_outbox']) {
          await assert.rejects(mon.query(`select * from public.${tab}`), { code: '42501' });
        }
        await assert.rejects(
          mon.query("select wp_platform.acquire_run('2026-12-31T18:30:00Z'::timestamptz)"),
          { code: '42501' },
        );
        await mon.query('reset role');

        // wp_platform_monitor has no direct table rights and cannot touch customer tables.
        await mon.query('set role wp_platform_monitor');
        await assert.rejects(mon.query('select * from public.platform_daily_checks'), { code: '42501' });
        await assert.rejects(mon.query('select * from public.platform_alert_outbox'), { code: '42501' });
        await assert.rejects(mon.query('select * from public.users'), { code: '42501' });
        await assert.rejects(mon.query('select * from public.status_pages'), { code: '42501' });

        // Year rollover in Asia/Kolkata: Dec 31 18:30 UTC == Jan 1 00:00 IST.
        assert.equal(
          (await mon.query("select wp_platform.ist_date('2026-12-31T18:29:59Z'::timestamptz)::text as d")).rows[0].d,
          '2026-12-31',
        );
        assert.equal(
          (await mon.query("select wp_platform.ist_date('2026-12-31T18:30:00Z'::timestamptz)::text as d")).rows[0].d,
          '2027-01-01',
        );

        // Reject future, obsolete, and invalid-lease invocations.
        const future = (
          await mon.query(
            "select wp_platform.acquire_run('2027-01-01T18:30:00Z'::timestamptz, '2026-12-31T18:30:00Z'::timestamptz, 60) as r",
          )
        ).rows[0].r;
        assert.deepEqual(future, { acquired: false, reason: 'future_invocation' });

        const obsolete = (
          await mon.query(
            "select wp_platform.acquire_run('2026-12-29T18:30:00Z'::timestamptz, '2026-12-31T18:30:00Z'::timestamptz, 60) as r",
          )
        ).rows[0].r;
        assert.deepEqual(obsolete, { acquired: false, reason: 'obsolete_invocation' });

        await assert.rejects(
          mon.query(
            "select wp_platform.acquire_run('2026-12-31T18:30:00Z'::timestamptz, '2026-12-31T18:30:00Z'::timestamptz, 5)",
          ),
          { code: 'PT400' },
        );

        // Simultaneous writers compete for the same India-date run lease.
        await peer.query('set role wp_platform_monitor');
        const slot = '2026-12-31T18:30:00Z';
        const now0 = '2026-12-31T18:30:01Z';
        const [r1, r2] = await Promise.all([
          mon.query('select wp_platform.acquire_run($1::timestamptz, $2::timestamptz, 60) as r', [slot, now0]),
          peer.query('select wp_platform.acquire_run($1::timestamptz, $2::timestamptz, 60) as r', [slot, now0]),
        ]);
        const results = [r1.rows[0].r, r2.rows[0].r];
        const winner = results.find((r) => r.acquired);
        const loser = results.find((r) => !r.acquired);
        assert.ok(winner, 'exactly one concurrent writer must win the lease');
        assert.equal(winner.check_date, '2027-01-01');
        assert.equal(winner.attempts, 1);
        assert.deepEqual(loser, { acquired: false, reason: 'lease_held', check_date: '2027-01-01' });

        // Expired lease takeover fences out the previous writer.
        const afterExpiry = '2026-12-31T18:31:02Z';
        const takeover = (
          await peer.query('select wp_platform.acquire_run($1::timestamptz, $2::timestamptz, 60) as r', [
            slot,
            afterExpiry,
          ])
        ).rows[0].r;
        assert.equal(takeover.acquired, true);
        assert.equal(takeover.attempts, 2);
        assert.notEqual(takeover.lease_token, winner.lease_token);

        const staleWrite = (
          await mon.query(
            "select wp_platform.record_observation($1::date, $2::uuid, 'api', $3::timestamptz, 'operational', 'ok', 200, 120, 1, false, $3::timestamptz) as ok",
            [winner.check_date, winner.lease_token, afterExpiry],
          )
        ).rows[0].ok;
        assert.equal(staleWrite, false);

        const staleFinish = (
          await mon.query(
            "select wp_platform.finish_run($1::date, $2::uuid, 'completed', 'ok', $3::timestamptz) as ok",
            [winner.check_date, winner.lease_token, afterExpiry],
          )
        ).rows[0].ok;
        assert.equal(staleFinish, false);

        // Winner records one passing result; duplicate for same India date is rejected.
        const firstWrite = (
          await peer.query(
            "select wp_platform.record_observation($1::date, $2::uuid, 'api', $3::timestamptz, 'failed', 'timeout', null, 5000, 3, false, $3::timestamptz) as ok",
            [takeover.check_date, takeover.lease_token, afterExpiry],
          )
        ).rows[0].ok;
        assert.equal(firstWrite, true);

        const dupWrite = (
          await peer.query(
            "select wp_platform.record_observation($1::date, $2::uuid, 'api', $3::timestamptz, 'operational', 'ok', 200, 50, 1, false, $3::timestamptz) as ok",
            [takeover.check_date, takeover.lease_token, afterExpiry],
          )
        ).rows[0].ok;
        assert.equal(dupWrite, false);

        // Maintenance & unknown observations never alter alert state or enqueue alerts.
        assert.equal(
          (
            await peer.query(
              "select wp_platform.record_observation($1::date, $2::uuid, 'cdn', $3::timestamptz, 'unknown', 'observer_fault', null, null, 1, false, $3::timestamptz) as ok",
              [takeover.check_date, takeover.lease_token, afterExpiry],
            )
          ).rows[0].ok,
          true,
        );
        assert.equal(
          (
            await peer.query(
              "select wp_platform.record_observation($1::date, $2::uuid, 'docs', $3::timestamptz, 'failed', 'http_status', 503, 90, 3, true, $3::timestamptz) as ok",
              [takeover.check_date, takeover.lease_token, afterExpiry],
            )
          ).rows[0].ok,
          true,
        );
        assert.equal(
          (
            await peer.query(
              "select wp_platform.finish_run($1::date, $2::uuid, 'completed', 'done', $3::timestamptz) as ok",
              [takeover.check_date, takeover.lease_token, afterExpiry],
            )
          ).rows[0].ok,
          true,
        );

        // Verify recipient & channel allowlist constraint directly as owner.
        await assert.rejects(
          owner.query(`
            insert into public.platform_alert_outbox(service_id, check_date, transition, recipient, observed_at)
            values ('api', '2027-01-01', 'failure', 'customer@example.test', '2026-12-31T18:31:02Z')
          `),
          { code: '23514' },
        );

        // Day 2: repeated failure for 'api' must NOT create a duplicate failure alert.
        const day2Slot = '2027-01-01T18:30:00Z';
        const day2Run = (
          await mon.query('select wp_platform.acquire_run($1::timestamptz, $1::timestamptz, 60) as r', [day2Slot])
        ).rows[0].r;
        assert.equal(day2Run.check_date, '2027-01-02');
        assert.equal(
          (
            await mon.query(
              "select wp_platform.record_observation($1::date, $2::uuid, 'api', $3::timestamptz, 'failed', 'http_status', 500, 100, 3, false, $3::timestamptz) as ok",
              [day2Run.check_date, day2Run.lease_token, day2Slot],
            )
          ).rows[0].ok,
          true,
        );
        assert.equal(
          (
            await mon.query(
              "select wp_platform.finish_run($1::date, $2::uuid, 'completed', 'done', $3::timestamptz) as ok",
              [day2Run.check_date, day2Run.lease_token, day2Slot],
            )
          ).rows[0].ok,
          true,
        );

        // Populate days 3..91 (day 3 = missing gap; day 4..91 = operational for 'marketing'; 'api' stays open/failed).
        for (let offset = 3; offset <= 90; offset++) {
          const ts = new Date(Date.parse('2026-12-31T18:30:00Z') + offset * 86400000).toISOString();
          const run = (
            await mon.query('select wp_platform.acquire_run($1::timestamptz, $1::timestamptz, 60) as r', [ts])
          ).rows[0].r;
          assert.equal(run.acquired, true);
          await mon.query(
            "select wp_platform.record_observation($1::date, $2::uuid, 'marketing', $3::timestamptz, 'operational', 'ok', 200, 80, 1, false, $3::timestamptz)",
            [run.check_date, run.lease_token, ts],
          );
          await mon.query(
            "select wp_platform.finish_run($1::date, $2::uuid, 'completed', 'done', $3::timestamptz)",
            [run.check_date, run.lease_token, ts],
          );
        }

        // Day 91: check alert outbox had only 1 failure for 'api', none for 'cdn'/'docs'.
        const outboxBeforePrune = (
          await owner.query(
            'select service_id, check_date::text, transition, state from public.platform_alert_outbox order by check_date, service_id',
          )
        ).rows;
        assert.deepEqual(outboxBeforePrune, [
          { service_id: 'api', check_date: '2027-01-01', transition: 'failure', state: 'pending' },
        ]);

        // Also seed a delivered outbox row on day 1 (for 'v1') and a review row on day 1 (for 'v2') to test pruning rules.
        await owner.query(`
          insert into public.platform_alert_outbox(service_id, check_date, transition, observed_at, state, outcome)
          values
            ('v1', '2027-01-01', 'failure', '2026-12-31T18:31:00Z', 'delivered', 'accepted'),
            ('v2', '2027-01-01', 'failure', '2026-12-31T18:31:00Z', 'review', 'uncertain')
        `);

        // Reject keep_days < 90.
        await assert.rejects(
          mon.query("select wp_platform.prune_expired('2027-03-31T18:30:00Z'::timestamptz, 89)"),
          { code: 'PT400' },
        );

        // Prune on day 91 (2027-04-01 IST = 2027-03-31T18:30:00Z). Must drop 2027-01-01 only.
        const pruned = (
          await mon.query("select wp_platform.prune_expired('2027-03-31T18:30:00Z'::timestamptz, 90) as p")
        ).rows[0].p;
        assert.equal(pruned.cutoff_date, '2027-01-02');
        assert.equal(pruned.deleted_checks, 3); // api, cdn, docs on 2027-01-01
        assert.equal(pruned.deleted_runs, 1); // 2027-01-01 run
        assert.equal(pruned.deleted_outbox, 1); // delivered v1 row only

        // Pending and review outbox rows + unresolved alert_state MUST survive day-91 pruning.
        const outboxAfterPrune = (
          await owner.query(
            'select service_id, check_date::text, state from public.platform_alert_outbox order by service_id',
          )
        ).rows;
        assert.deepEqual(outboxAfterPrune, [
          { service_id: 'api', check_date: '2027-01-01', state: 'pending' },
          { service_id: 'v2', check_date: '2027-01-01', state: 'review' },
        ]);
        const apiAlert = (
          await owner.query(
            "select last_state, alert_open, opened_date::text from public.platform_alert_state where service_id = 'api'",
          )
        ).rows[0];
        assert.deepEqual(apiAlert, { last_state: 'failed', alert_open: true, opened_date: '2027-01-01' });

        // Exactly 90 calendar dates remain in the window (2027-01-02 .. 2027-04-01).
        const remainingRange = (
          await owner.query(
            'select min(check_date)::text as first_day, max(check_date)::text as last_day from public.platform_daily_checks',
          )
        ).rows[0];
        assert.deepEqual(remainingRange, { first_day: '2027-01-02', last_day: '2027-04-01' });

        // Recovery on day 92 (2027-04-02 IST) resolves the surviving unresolved alert and enqueues recovery.
        const day92Slot = new Date(Date.parse('2026-12-31T18:30:00Z') + 91 * 86400000).toISOString();
        const day92Run = (
          await mon.query('select wp_platform.acquire_run($1::timestamptz, $1::timestamptz, 60) as r', [day92Slot])
        ).rows[0].r;
        assert.equal(day92Run.check_date, '2027-04-02');
        await mon.query(
          "select wp_platform.record_observation($1::date, $2::uuid, 'api', $3::timestamptz, 'operational', 'ok', 200, 75, 1, false, $3::timestamptz)",
          [day92Run.check_date, day92Run.lease_token, day92Slot],
        );
        const resolved = (
          await owner.query(
            "select last_state, alert_open, opened_date from public.platform_alert_state where service_id = 'api'",
          )
        ).rows[0];
        assert.deepEqual(resolved, { last_state: 'operational', alert_open: false, opened_date: null });
        const apiTransitions = (
          await owner.query(
            "select transition, check_date::text from public.platform_alert_outbox where service_id = 'api' order by check_date",
          )
        ).rows;
        assert.deepEqual(apiTransitions, [
          { transition: 'failure', check_date: '2027-01-01' },
          { transition: 'recovery', check_date: '2027-04-02' },
        ]);

        // Prune again is idempotent.
        const secondPrune = (
          await mon.query("select wp_platform.prune_expired('2027-03-31T18:30:00Z'::timestamptz, 90) as p")
        ).rows[0].p;
        assert.equal(secondPrune.deleted_checks, 0);
        assert.equal(secondPrune.deleted_runs, 0);
        assert.equal(secondPrune.deleted_outbox, 0);

        // Customer data untouched.
        const afterCustomer = (
          await owner.query(`
            select
              (select count(*)::int from public.users) as users,
              (select count(*)::int from public.projects) as projects,
              (select count(*)::int from public.status_pages) as status_pages
          `)
        ).rows[0];
        assert.deepEqual(afterCustomer, beforeCustomer);
      } finally {
        await peer.query('reset role').catch(() => {});
        await mon.query('reset role').catch(() => {});
        await owner.query('delete from public.platform_alert_outbox');
        await owner.query('delete from public.platform_alert_state');
        await owner.query('delete from public.platform_daily_checks');
        await owner.query('delete from public.platform_daily_runs');
        peer.release();
        mon.release();
        owner.release();
      }
    });
  }
}
