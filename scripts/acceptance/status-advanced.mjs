import assert from 'node:assert/strict';
import { request } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { mock } from 'node:test';
import { gateway } from '../../packages/status-web/src/server.js';
import { tick } from '../../packages/status-worker/src/scheduler.js';
import { freePort } from './local-database.mjs';

export async function advanced({ api, owner, org, page, c, db, row, query, servers }) {
  const { generateToken } = await import('../../packages/server/src/utils/jwt.js');
  const tokenId = randomUUID();
  await query(
    "insert into user_sessions(user_id,token_id,expires_at) values ($1,$2,now()+interval '1 hour')",
    owner,
    tokenId,
  );
  const auth = generateToken(owner, { tokenId });
  const hostname = 'status.customer.test';
  const site = 'https://' + hostname;
  const port = await freePort();
  const web = gateway({ api, site, custom: true });
  servers.push(web);
  web.listen(port, '127.0.0.1');
  await once(web, 'listening');
  const visit = (path = '/', host = hostname) =>
    new Promise((resolve, reject) => {
      const req = request({ hostname: '127.0.0.1', port, path, headers: { Host: host } }, async (res) => {
        const chunks = [];
        for await (const chunk of res) chunks.push(chunk);
        resolve({ code: res.statusCode, text: Buffer.concat(chunks).toString() });
      });
      req.on('error', reject);
      req.end();
    });
  const admin = async (path, method, body, expected = 200) => {
    const response = await fetch(api + '/api/v1/status/' + path, {
      method,
      headers: { authorization: 'Bearer ' + auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, expected, path);
    return (await response.json()).data;
  };
  process.env.WP_STATUS_DOMAINS = 'true';
  const first = 'pages/' + page + '/domain';
  await admin(first, 'POST', { hostname: 'app.webpulseanalytics.tech' }, 400);
  const before = await admin(first, 'POST', { hostname });
  assert.equal((await visit()).code, 404);
  await admin(first + '/verify', 'POST', {}, 400);
  process.env.WP_STATUS_TLS_HOSTS = hostname;
  let txt = '';
  mock.method(Resolver.prototype, 'resolveTxt', async (host) => {
    assert.ok(['_webpulse-domain.' + hostname, '_webpulse-status.hook.test'].includes(host));
    return [[txt]];
  });
  mock.method(Resolver.prototype, 'resolve4', async () => ['1.1.1.1']);
  mock.method(Resolver.prototype, 'resolve6', async () => []);
  try {
    await admin(first + '/verify', 'POST', {}, 400);
    txt = 'webpulse-domain=' + before.challenge;
    await admin(first + '/verify', 'POST', {});
    assert.match((await visit()).text, /Local · Service status/);
    assert.equal((await visit('/p/sample')).code, 404);
    assert.equal((await visit('/', 'wrong.test')).code, 403);
    process.env.WP_STATUS_TLS_HOSTS = '';
    assert.equal((await visit()).code, 404);
    process.env.WP_STATUS_TLS_HOSTS = hostname;
    const other = await row(
      "insert into status_pages(organization_id,name,slug,published) values ($1,'Second','second',true) returning id",
      org,
    );
    const second = 'pages/' + other.id + '/domain';
    const pending = await admin(second, 'POST', { hostname });
    await admin(second + '/verify', 'POST', {}, 400);
    txt = 'webpulse-domain=' + pending.challenge;
    await admin(second + '/verify', 'POST', {}, 409);
    await admin(first, 'DELETE');
    assert.equal((await visit()).code, 404);
    await admin(second + '/verify', 'POST', {});
    assert.match((await visit()).text, /Second · Service status/);
    await query("update status_domains set verified_until=now()-interval '1 second'");
    assert.equal((await visit()).code, 404);
    await admin(second + '/verify', 'POST', {}, 409);
    const renewal = await admin(second, 'POST', { hostname });
    assert.notEqual(renewal.challenge, pending.challenge);
    await admin(second + '/verify', 'POST', {}, 400);
    txt = 'webpulse-domain=' + renewal.challenge;
    await admin(second + '/verify', 'POST', {});
    assert.equal((await visit()).code, 200);
    process.env.WP_STATUS_WEBHOOKS = 'true';
    const hook = await admin(
      'webhooks',
      'POST',
      { pageId: page, url: 'https://hook.test/report', secret: 'c'.repeat(64) },
      201,
    );
    const check = 'webhooks/' + hook.id + '/verify';
    await admin(check, 'POST', {}, 400);
    txt =
      'webpulse-status=' +
      (await admin('pages/' + page + '/subscribers', 'GET')).find((r) => r.id === hook.id).challenge;
    await admin(check, 'POST', {});
    assert.ok((await row('select verified_at from status_subscribers where id=$1', hook.id)).verified_at);
  } finally {
    mock.restoreAll();
  }
  console.log(
    'Domain proof, TLS gate, conflict, detach, reassignment, expiry, renewal and webhook authorization passed.',
  );
  await query(
    'update users set custom_limits=$1 where id=$2',
    { features: { status_pages: true }, status: { minInterval: 60, monitors: 2 } },
    owner,
  );
  const { id } = await row(
    "insert into status_monitors(page_id,component_id,target_url,interval_seconds) values($1,$2,'https://service.test/',60) returning id",
    page,
    c,
  );
  const worker = await db.connect();
  try {
    await worker.query('set role wp_status_worker');
    async function round(primary, peer) {
      await query('update status_monitors set next_due_at=clock_timestamp() where id=$1', id);
      const run = (role, outcome) =>
        tick(
          worker,
          async (job) => {
            if (outcome === 'unverified') return { outcome };
            assert.equal(
              (await worker.query('select wp_status.authorize($1,$2) ok', [job.id, job.token])).rows[0].ok,
              true,
            );
            return { outcome, code: outcome === 'ok' ? 200 : null };
          },
          new AbortController().signal,
          role,
        );
      await run('primary', primary);
      if (peer) await run('peer', peer);
      else {
        await query("update status_jobs set lease_until=now()-interval '1 second'");
        await worker.query('select wp_status.schedule()');
      }
      return row(
        'select outcome,regions,failures from status_checks c join status_monitors m on m.id=c.monitor_id where m.id=$1 order by scheduled_at desc limit 1',
        id,
      );
    }
    assert.deepEqual(await round('timeout', 'ok'), {
      outcome: 'worker',
      failures: 0,
      regions: { primary: 'timeout', peer: 'ok' },
    });
    assert.equal((await round('timeout', 'connection')).failures, 1);
    assert.deepEqual(await round('timeout'), {
      outcome: 'worker',
      failures: 0,
      regions: { primary: 'timeout', peer: 'missing' },
    });
    assert.equal((await round('ok', 'ok')).outcome, 'ok');
    const history = await admin('monitors/' + id + '/checks', 'GET');
    assert.equal(history.items[1].regions.peer, 'missing');
    assert.equal(history.items[3].regions.primary, 'timeout');
    assert.deepEqual(await round('unverified', 'ok'), {
      outcome: 'unverified',
      failures: 0,
      regions: { primary: 'unverified', peer: 'skipped' },
    });
    assert.deepEqual(await row('select enabled,verified_until from status_monitors where id=$1', id), {
      enabled: false,
      verified_until: null,
    });
  } finally {
    await worker.query('reset role');
    worker.release();
  }
  console.log('Regional disagreement, failure quorum, missing coverage and healthy pair passed.');
}
