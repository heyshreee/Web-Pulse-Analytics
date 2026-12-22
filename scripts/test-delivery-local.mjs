import './acceptance/local-environment.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { randomUUID, randomBytes } from 'node:crypto';
import { contact } from '../packages/status-worker/src/delivery/contact.js';

process.env.EDITION = 'cloud';
const { startLocalDatabase, killProc } = await import('./acceptance/local-database.mjs');
const fixture = await startLocalDatabase();
const db = fixture.dbPool;
const query = (sql, ...args) => db.query(sql, args);
const row = async (sql, ...args) => (await query(sql, ...args)).rows[0];
const key = randomBytes(32).toString('hex');
const owner = randomUUID(),
  org = randomUUID();
const host = '127.0.0.1';
const servers = [];
async function listen(server) {
  servers.push(server);
  server.listen(0, host);
  await once(server, 'listening');
  return 'http://' + host + ':' + server.address().port;
}
try {
  await query(
    'create role wp_fixture_read nologin;grant usage on schema public to wp_fixture_read;grant select(id) on projects,user_sessions to wp_fixture_read',
  );
  Object.assign(process.env, {
    WP_PLATFORM_DIAGNOSTICS: 'true',
    WP_PLATFORM_DIAGNOSTIC_TOKEN: randomBytes(32).toString('hex'),
    WP_PLATFORM_READ_KEY: fixture.diagnosticJwt,
    CLOUD_MODE: 'true',
    WP_STATUS_ENABLED: 'false',
    WP_STATUS_CONTACT_KEY: key,
    BILLING_ENABLED: 'false',
    BILLING_HOLD: 'true',
    JWT_SECRET: fixture.appJwtSecret,
    SUPABASE_URL: 'http://' + host + ':' + fixture.proxyPort,
    SUPABASE_SERVICE_KEY: fixture.serviceRoleJwt,
    FRONTEND_URL: 'http://localhost:5173',
    BACKEND_URL: 'http://localhost:3000',
  });
  const { default: createApp } = await import('../packages/server/src/app.js');
  const { createServer } = await import('node:http');
  const api = await listen(createServer(createApp()));
  await query("insert into users(id,email,plan,custom_limits) values ($1,'local@example.test','pro',$2)", owner, {
    features: { status_pages: true },
  });
  await query("insert into organizations(id,owner_id,name) values ($1,$2,'Local')", org, owner);
  await query("insert into organization_members values ($1,$2,'owner','active')", org, owner);
  const { id: page } = await row(
    "insert into status_pages(organization_id,name,slug,published,subscriptions) values ($1,'Local','sample',true,true) returning id",
    org,
  );
  const { rollout } = await import('./acceptance/status-rollout.mjs');
  await rollout({ db, api, owner, servers });
  const submit = async (action, body, slug = 'sample', expected = 202) => {
    const response = await fetch(api + '/api/v1/public/status/' + slug + '/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, expected);
    return response.json();
  };
  const email = 'Reader@example.test';
  await submit('subscribe', { email }, 'sample', 404);
  process.env.WP_STATUS_NOTIFICATIONS = 'true';
  const first = await submit('subscribe', { email });
  assert.deepEqual(first, { success: true, data: { accepted: true } });
  assert.deepEqual(await submit('subscribe', { email: email.toLowerCase() }), first);
  assert.deepEqual(await submit('subscribe', { email }, 'absent'), first);
  const getSub = () => row('select * from status_subscribers where page_id=$1', page);
  const sub = await getSub();
  const raw = contact(sub, key);
  assert.equal(raw.address, email.toLowerCase());
  assert.throws(() => contact({ ...sub, generation: randomUUID() }, key));
  assert.ok(!JSON.stringify(sub).includes(raw.address) && !JSON.stringify(sub).includes(raw.verify));
  assert.equal((await query('select * from status_notifications')).rowCount, 1);
  assert.equal(sub.verified_at, null);
  await submit('verify', { token: raw.verify }, 'other');
  await submit('verify', { token: raw.unsubscribe });
  assert.equal((await getSub()).verified_at, null);
  await query(
    "update status_subscribers set requested_at=now()-interval '1 hour',expires_at=now()-interval '1 minute'",
  );
  assert.deepEqual(await submit('verify', { token: raw.verify }), first);
  assert.equal((await getSub()).verified_at, null);
  await submit('subscribe', { email });
  const next = contact(await getSub(), key);
  assert.notEqual(next.verify, raw.verify);
  await submit('verify', { token: raw.verify });
  assert.equal((await getSub()).verified_at, null);
  await submit('verify', { token: next.verify });
  const stamp = (await getSub()).verified_at;
  assert.ok(stamp);
  assert.deepEqual(await submit('verify', { token: next.verify }), first);
  assert.deepEqual(await submit('subscribe', { email }), first);
  assert.deepEqual((await getSub()).verified_at, stamp);
  await query(
    "insert into status_notifications(page_id,subscriber_id,generation,channel,event_key,kind,source_id,revision,state) select page_id,id,generation,channel,'test','update',id,'fixture','retry' from status_subscribers",
  );
  await submit('unsubscribe', { token: next.unsubscribe }, 'other');
  assert.equal((await getSub()).revoked_at, null);
  await submit('unsubscribe', { token: next.unsubscribe });
  assert.deepEqual(await submit('unsubscribe', { token: next.unsubscribe }), first);
  assert.ok((await getSub()).revoked_at);
  assert.equal((await row("select state from status_notifications where event_key='test'")).state, 'cancelled');
  console.log(
    'Consent, generic responses, encrypted contact, expiry, token scope, replay and retry cancellation passed.',
  );
  const { dispatch } = await import('../packages/status-worker/src/delivery/main.js');
  const sent = [];
  let mode = 'ok';
  const sink = await listen(
    createServer(async (req, res) => {
      assert.equal(req.url, '/messages');
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const message = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(message.id, req.headers['idempotency-key']);
      assert.equal(req.headers.authorization, 'Bearer ' + key);
      sent.push(message);
      if (mode === 'lost') return req.socket.destroy();
      if (mode === 'retry') res.writeHead(503, { 'X-Delivery-Accepted': 'false' });
      if (mode === 'fail') res.writeHead(422);
      res.end('private provider text');
    }),
  );
  const client = await db.connect();
  const config = { site: api, sink, token: key, key };
  const send = () => dispatch(client, config);
  const admin = async (action, id, data = {}) =>
    (await row('select status_operations_api($1,$2,$3,$4) result', owner, action, id, data)).result;
  const { id: c } = await row(
    "insert into status_components(page_id,name,visible) values ($1,'API',true) returning id",
    page,
  );
  const create = () =>
    admin('incident.create', null, {
      pageId: page,
      componentIds: [c],
      title: 'Slow reports',
      severity: 'major',
      visible: true,
    });
  const last = () => row('select * from status_notifications order by created_at desc limit 1');
  const due = () => query("update status_notifications set next_attempt=now() where state='retry'");
  try {
    await client.query('set role wp_status_dispatch');
    const consent = async (action, data) => row("select status_consent('sample',$1,$2)", action, data);
    const { registration } = await import('../packages/server/src/modules/status/consent.js');
    const { createHash } = await import('node:crypto');
    const approve = async (address, preferences = {}) => {
      await consent('subscribe', registration({ email: address, ...preferences }));
      assert.equal(await send(), true);
      const msg = sent.at(-1);
      assert.equal(msg.to, address);
      const verify = msg.text.match(/#verify=([A-Za-z0-9_-]+)/)[1];
      await consent('verify', { digest: createHash('sha256').update(verify).digest('hex') });
    };
    await consent('subscribe', registration({ email: 'pending@example.test' }));
    await send();
    await create();
    assert.equal(await send(), false);
    await approve('live@example.test');
    sent.length = 0;
    const incident = await create();
    await admin('update.create', incident.id, { internalNote: 'Private only' });
    await admin('update.create', incident.id, {
      visible: true,
      message: 'Public fix',
      internalNote: 'Secret diagnosis',
    });
    for (const state of ['identified', 'monitoring', 'resolved'])
      await admin('incident.edit', incident.id, { state });
    const window = await admin('maintenance.create', page, {
      componentIds: [c],
      title: 'Upgrade',
      visible: true,
      startsAt: new Date(Date.now() + 120000),
      endsAt: new Date(Date.now() + 3600000),
    });
    await admin('maintenance.edit', window.id, { title: 'Upgrade' });
    mode = 'retry';
    await send();
    assert.equal(await send(), false);
    const retry = await row("select * from status_notifications where state='retry'");
    assert.equal(retry.attempts, 1);
    assert.ok(Date.parse(retry.next_attempt) > Date.now() + 20000);
    mode = 'ok';
    await due();
    for (let i = 0; i < 4; i++) assert.equal(await send(), true);
    assert.equal(sent[0].id, sent[1].id);
    assert.deepEqual(
      sent.slice(1).map((x) => x.subject),
      ['Incident opened', 'Incident update', 'Service recovered', 'Scheduled maintenance'],
    );
    assert.match(sent[2].text, /Public fix/);
    assert.doesNotMatch(JSON.stringify(sent), /Private only|Secret diagnosis|pending@/);
    assert.equal(await send(), false);
    await create();
    mode = 'retry';
    for (let i = 0; i < 4; i++) {
      await due();
      await send();
    }
    assert.equal((await last()).state, 'failed');
    assert.equal((await last()).attempts, 4);
    await create();
    mode = 'lost';
    await send();
    assert.equal((await last()).state, 'review');
    assert.equal(await send(), false);
    await create();
    mode = 'fail';
    await send();
    assert.equal((await last()).outcome, 'rejected');
    assert.doesNotMatch(JSON.stringify(await last()), /private provider|example.test/);
    const redacted = await create();
    await admin('incident.edit', redacted.id, { visible: false });
    await send();
    assert.equal((await last()).state, 'cancelled');
    await create();
    const claim = async () => (await client.query('select wp_status.take_delivery(false) job')).rows[0].job;
    const beforeWithdrawal = await claim();
    const payload = async (lease) =>
      (await client.query('select wp_status.delivery_payload($1,$2) job', [beforeWithdrawal.id, lease])).rows[0]
        .job;
    assert.equal(await payload(randomUUID()), null);
    assert.equal((await payload(beforeWithdrawal.lease)).kind, 'opened');
    await admin('incident.edit', (await last()).source_id, { visible: false });
    assert.equal(await payload(beforeWithdrawal.lease), null);
    assert.equal((await last()).state, 'cancelled');
    await create();
    const claimed = await claim();
    assert.equal(await claim(), null);
    await query("update status_notifications set lease_until=now() where state='sending'");
    assert.equal(await claim(), null);
    assert.equal((await last()).state, 'review');
    assert.equal(
      (await client.query("select wp_status.finish_delivery($1,$2,'accepted') ok", [claimed.id, claimed.lease]))
        .rows[0].ok,
      false,
    );
    console.log(
      'Transactional fanout, private drafts, ordered mail, deduplication, retry cap, lost ACK, withdrawal and expired lease passed.',
    );
    mode = 'ok';
    await approve('essentials@example.test', { updates: false, maintenance: false });
    sent.length = 0;
    const review = (visible, message) =>
      row("select status_postmortem($1,'postmortem.create',$2,$3)", owner, incident.id, { visible, message });
    await review(false, 'Private draft');
    const timeline = async () =>
      (await row("select status_site('sample','{}') page")).page.incidents.items.find((i) => i.id === incident.id)
        .updates;
    assert.deepEqual(
      (await timeline()).map((u) => u.message),
      ['Public fix'],
    );
    assert.equal(await send(), false);
    await review(true, 'Approved review');
    assert.deepEqual(
      (await timeline()).map((u) => u.message),
      ['Public fix', 'Postmortem · Approved review'],
    );
    await admin('maintenance.edit', window.id, { title: 'Rescheduled' });
    await admin('maintenance.edit', window.id, { title: 'Latest maintenance' });
    for (let i = 0; i < 3; i++) assert.equal(await send(), true);
    assert.equal(await send(), false);
    assert.deepEqual(
      sent.map((x) => x.to),
      ['live@example.test', 'live@example.test'],
    );
    assert.match(sent[0].text, /Approved review/);
    assert.match(sent[1].text, /Latest maintenance/);
    assert.doesNotMatch(JSON.stringify(sent), /Rescheduled|Private draft/);
    console.log('Approved review, draft isolation, timeline ordering and preferences passed.');
  } finally {
    await client.query('reset role');
    client.release();
  }
  for (let i = 0; i < 6; i++) await submit('verify', { token: raw.verify });
  await submit('verify', { token: raw.verify }, 'sample', 429);
  // Roll back the feature switches while retaining the additive schema and queued IDs.
  sent.length = 0;
  await create();
  const jobs = async () =>
    (await query("select id from status_notifications where state='pending' order by id")).rows;
  const queued = await jobs();
  assert.equal(queued.length, 2);
  process.env.WP_STATUS_NOTIFICATIONS = 'false';
  await submit('subscribe', { email }, 'sample', 404);
  const site = await (await fetch(api + '/api/v1/public/status/sample/site')).json();
  assert.equal(site.data.summary.name, 'Local');
  assert.equal(site.data.subscriptions, undefined);
  assert.deepEqual(await jobs(), queued);
  const password = randomBytes(32).toString('hex');
  await query(
    "create role local_dispatch login noinherit password '" +
      password +
      "'; grant wp_status_dispatch to local_dispatch",
  );
  const launch = (enabled) =>
    spawn(process.execPath, ['packages/status-worker/src/delivery/main.js'], {
      windowsHide: true,
      stdio: 'ignore',
      env: {
        SystemRoot: process.env.SystemRoot,
        WP_STATUS_NOTIFICATIONS: enabled,
        WP_STATUS_CONTACT_KEY: key,
        WP_STATUS_SITE_ORIGIN: api,
        WP_MAIL_ORIGIN: sink,
        WP_MAIL_TOKEN: key,
        WP_DISPATCH_DATABASE_URL:
          'postgresql://local_dispatch:' + password + '@127.0.0.1:' + db.options.port + '/cloud',
      },
    });
  const [disabled] = await once(launch('false'), 'exit');
  assert.equal(disabled, 1);
  assert.deepEqual(await jobs(), queued);
  process.env.WP_STATUS_NOTIFICATIONS = 'true';
  const runners = [launch('true'), launch('true')];
  try {
    for (let i = 0; i < 100; i++) {
      if (
        (
          await row(
            "select count(*)::int n from status_notifications where id=any($1) and state='delivered'",
            queued.map((j) => j.id),
          )
        ).n === 2
      )
        break;
      await sleep(100);
    }
    assert.deepEqual(
      sent.map((m) => m.id).sort(),
      queued.map((j) => j.id),
    );
    assert.equal(
      (
        await row(
          "select count(*)::int n from status_notifications where id=any($1) and state='delivered'",
          queued.map((j) => j.id),
        )
      ).n,
      2,
    );
  } finally {
    for (const runner of runners)
      if (runner.exitCode === null) {
        const done = once(runner, 'exit');
        killProc(runner);
        await done;
      }
  }
  console.log(
    'Feature rollback preserved the outbox. Two restricted dispatcher processes delivered once per recipient.',
  );
  const { advanced } = await import('./acceptance/status-advanced.mjs');
  await advanced({ api, owner, org, page, c, db, row, query, servers });
  const { exerciseRotation } = await import('./acceptance/status-rotation.mjs');
  await exerciseRotation(db, key);
} finally {
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
  await fixture.close();
}
