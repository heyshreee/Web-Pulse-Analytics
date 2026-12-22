import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { gateway } from '../../packages/status-web/src/server.js';
import { freePort, killProc, waitForHttp } from './local-database.mjs';

export async function rollout({ db, api, owner, servers }) {
  const port = await freePort();
  const site = 'http://127.0.0.1:' + port;
  const web = gateway({ site, api });
  servers.push(web);
  web.listen(port, '127.0.0.1');
  await once(web, 'listening');
  const read = async (slug, expected) => {
    const res = await fetch(site + '/p/' + slug);
    assert.equal(res.status, expected);
    return res.text();
  };
  const other = randomUUID(),
    org = randomUUID();
  await db.query("insert into users(id,email,plan) values($1,'holdout@example.test','pro')", [other]);
  await db.query("insert into organizations(id,owner_id,name) values($1,$2,'Holdout')", [org, other]);
  await db.query(
    "insert into status_pages(organization_id,name,slug,published) values($1,'Withheld','holdout',true)",
    [org],
  );
  const url = 'http://127.0.0.1:' + (await freePort());
  const password = randomBytes(24).toString('hex');
  await db.query(
    "create role local_canary login noinherit password '" + password + "'; grant wp_status_worker to local_canary",
  );
  const launch = (enabled) =>
    spawn(process.execPath, ['packages/status-worker/src/main.js'], {
      windowsHide: true,
      stdio: 'ignore',
      env: {
        SystemRoot: process.env.SystemRoot,
        WP_STATUS_WORKER_ENABLED: enabled,
        WP_STATUS_HEALTH_PORT: new URL(url).port,
        WP_STATUS_DATABASE_URL:
          'postgresql://local_canary:' + password + '@127.0.0.1:' + db.options.port + '/cloud',
      },
    });
  await read('sample', 404);
  assert.equal((await once(launch('false'), 'exit'))[0], 1);
  const worker = launch('true');
  try {
    assert.equal((await waitForHttp(url + '/health/ready', 10000)).status, 200);
    process.env.WP_STATUS_ENABLED = 'true';
    await read('holdout', 404);
    assert.match(await read('sample', 200), /Local · Service status/);
    assert.equal((await fetch(api + '/health/ready')).status, 403);
    const ready = await fetch(api + '/health/ready', {
      headers: { authorization: 'Bearer ' + process.env.WP_PLATFORM_DIAGNOSTIC_TOKEN },
    });
    assert.equal(ready.status, 200);
    process.env.WP_STATUS_ENABLED = 'false';
    await read('sample', 404);
    assert.equal(
      (
        await db.query(
          'select count(*)::int n from status_pages p join organizations o on o.id=p.organization_id where o.owner_id=$1 and published',
          [owner],
        )
      ).rows[0].n,
      1,
    );
  } finally {
    if (worker.exitCode === null) {
      const exit = once(worker, 'exit');
      killProc(worker);
      await exit;
    }
  }
  await assert.rejects(fetch(url + '/health/ready'));
  process.env.WP_STATUS_ENABLED = 'true';
  await read('sample', 200);
  console.log('Default off, canary, holdout, API and worker readiness, site withdrawal and resumption passed.');
}
