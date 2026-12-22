// Always use disposable PostgreSQL and PostgREST, never a supplied database URL.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';

process.env.EDITION = 'cloud';
const { startLocalDatabase } = await import('./acceptance/local-database.mjs');

test('Status API through local PostgREST', async (t) => {
  const fixture = await startLocalDatabase();
  const db = fixture.dbPool;
  let server;
  t.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await fixture.close();
  });
  Object.assign(process.env, {
    CLOUD_MODE: 'true',
    WP_STATUS_ENABLED: 'true',
    BILLING_ENABLED: 'false',
    BILLING_HOLD: 'true',
    JWT_SECRET: fixture.appJwtSecret,
    SUPABASE_URL: 'http://127.0.0.1:' + fixture.proxyPort,
    SUPABASE_SERVICE_KEY: fixture.serviceRoleJwt,
    FRONTEND_URL: 'http://localhost:5173',
    BACKEND_URL: 'http://localhost:3000',
  });
  const { default: createApp } = await import('../packages/server/src/app.js');
  const { generateToken } = await import('../packages/server/src/utils/jwt.js');
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const root = 'http://127.0.0.1:' + server.address().port + '/api/v1/';
  const org = randomUUID();
  const policy = { features: { status_pages: true }, status: { pages: 3, monitors: 1, minInterval: 60 } };
  async function account(role) {
    const id = randomUUID(),
      tokenId = randomUUID();
    await db.query("insert into users(id,email,plan,custom_limits) values ($1,$2,'pro',$3)", [
      id,
      role + '@example.test',
      policy,
    ]);
    await db.query(
      "insert into user_sessions(user_id,token_id,expires_at) values ($1,$2,now()+interval '1 day')",
      [id, tokenId],
    );
    if (role === 'owner')
      await db.query("insert into organizations(id,owner_id,name) values ($1,$2,'Test')", [org, id]);
    if (role !== 'outside')
      await db.query("insert into organization_members values ($1,$2,$3,'active')", [org, id, role]);
    return generateToken(id, { tokenId });
  }
  const owner = await account('owner'),
    viewer = await account('viewer'),
    outside = await account('outside');
  async function request(method, path, body, expected = 200, token = owner) {
    const res = await fetch(root + 'status/' + path, {
      method,
      headers: {
        cookie: 'token=' + token,
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const payload = await res.json();
    assert.equal(
      res.status,
      expected,
      method + ' ' + path + ' returned ' + res.status + ' ' + (payload.code || ''),
    );
    assert.equal(payload.success, expected < 400);
    assert.match(res.headers.get('cache-control'), /no-store/);
    return payload.data;
  }
  const draft = { organizationId: org, name: 'Services', slug: 'example' };
  assert.deepEqual(await request('GET', 'workspaces'), [
    { id: org, name: 'Test', role: 'owner', intervals: [60, 300] },
  ]);
  assert.deepEqual(await request('GET', 'workspaces', undefined, 200, outside), []);
  await request('POST', 'pages', { ...draft, monogram: '<img>' }, 400);
  const page = await request('POST', 'pages', draft, 201);
  const path = 'pages/' + page.id;
  await request('GET', path + '/subscribers', undefined, 404);
  process.env.WP_STATUS_NOTIFICATIONS = 'true';
  process.env.WP_STATUS_CONTACT_KEY = 'b'.repeat(64);
  for (const role of [viewer, outside]) {
    const expected = role === viewer ? 403 : 404;
    for (const section of ['notifications', 'subscribers'])
      await request('GET', path + '/' + section, undefined, expected, role);
    await request('PATCH', path + '/subscriptions', { enabled: true }, expected, role);
  }
  await request('PATCH', path + '/subscriptions', { enabled: true, verified: true }, 400);
  assert.deepEqual(await request('GET', path + '/subscribers'), []);
  const hook = { pageId: page.id, url: 'https://receiver.test/status-hook', secret: '1'.repeat(64) };
  await request('POST', 'webhooks', hook, 404);
  process.env.WP_STATUS_WEBHOOKS = 'true';
  await request('POST', 'webhooks', hook, 403, viewer);
  await request('POST', 'webhooks', { ...hook, url: 'http://receiver.test/' }, 400);
  await request('POST', 'webhooks', { ...hook, url: 'https://127.0.0.1/' }, 400);
  const receiver = await request('POST', 'webhooks', hook, 201);
  const records = await request('GET', path + '/subscribers');
  assert.equal(records[0].id, receiver.id);
  assert.equal(records[0].verified_at, null);
  assert.ok(records[0].challenge);
  assert.doesNotMatch(JSON.stringify(records), /status-hook|secret|envelope|111111111111111111/);
  const privateRow = (await db.query('select * from status_subscribers where id=$1', [receiver.id])).rows[0];
  assert.ok(!JSON.stringify(privateRow).includes(hook.secret));
  await request('DELETE', 'subscribers/' + receiver.id, undefined, 403, viewer);
  await request('DELETE', 'subscribers/' + receiver.id);
  const afterHooks = (await request('GET', path)).revision;
  assert.equal(afterHooks, page.revision + 2);
  process.env.WP_STATUS_NOTIFICATIONS = 'false';
  assert.equal(page.published, false);
  assert.equal((await request('GET', 'pages?organizationId=' + org))[0].id, page.id);
  await request('POST', 'pages', draft, 409);
  await request('POST', 'pages', { ...draft, slug: 'platform' }, 400);
  await request('POST', 'pages', { ...draft, published: true }, 400);
  await request('PATCH', path, { name: 'edit' }, 403, viewer);
  await request('GET', path, undefined, 404, outside);
  const member = await account('member');
  await db.query("update organization_members set status='pending' where role='member'");
  await request('GET', path, undefined, 404, member);
  await db.query("update organization_members set status='active' where role='member'");
  await request('GET', path, undefined, 200, member);
  await db.query(
    "update user_sessions set revoked_at=now() where user_id in (select user_id from organization_members where role='member')",
  );
  const revoked = await fetch(root + 'status/' + path, { headers: { Authorization: 'Bearer ' + member } });
  assert.equal(revoked.status, 401);
  await request('GET', 'pages/' + randomUUID(), undefined, 404, owner);
  const edited = await request('PATCH', path, { name: 'Service health' });
  assert.equal(edited.revision, afterHooks + 1);
  assert.equal((await request('GET', path, undefined, 200, viewer)).name, 'Service health');
  const component = await request('POST', path + '/components', { name: 'Site' }, 201);
  assert.equal((await request('PATCH', 'components/' + component.id, { visible: true })).visible, true);
  assert.equal((await request('GET', path + '/components'))[0].id, component.id);
  await request('GET', 'components/' + component.id, undefined, 404, outside);
  const spare = await request('POST', path + '/components', { name: 'Spare' }, 201);
  await request('DELETE', 'components/' + spare.id);
  await request('GET', 'components/' + spare.id, undefined, 404);
  const config = { componentId: component.id, targetUrl: 'https://service.example.test', intervalSeconds: 60 };
  for (const bad of [
    { enabled: true },
    { verified_until: '2099' },
    { expectedCode: '200' },
    { timeoutMs: 0 },
    { targetUrl: 'https://user:password@example.test' },
    { targetUrl: 'http://127.0.0.1/' },
    { targetUrl: 'http://service.test/?x=1' },
  ]) {
    await request('POST', 'monitors', { ...config, ...bad }, 400);
  }
  await request('POST', 'monitors', { ...config, intervalSeconds: 30 }, 403);
  const attempts = await Promise.all(
    [1, 2].map(() =>
      fetch(root + 'status/monitors', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + owner, 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      }),
    ),
  );
  assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
  const monitor = (await attempts.find((r) => r.ok).json()).data;
  const monitorPath = 'monitors/' + monitor.id;
  assert.equal(monitor.enabled, false);
  assert.equal((await request('GET', path + '/monitors')).length, 1);
  await request('GET', monitorPath, undefined, 403, viewer);
  await request('GET', monitorPath, undefined, 404, outside);
  await request('PATCH', monitorPath, { failureThreshold: 1 }, 400);
  const moved = await request('PATCH', monitorPath, {
    targetUrl: 'https://second.example.test/health',
    failureThreshold: 4,
    recoveryThreshold: 3,
  });
  assert.equal(moved.failure_threshold, 4);
  assert.equal(moved.recovery_threshold, 3);
  assert.notEqual(moved.challenge, monitor.challenge);
  await db.query("update status_monitors set challenge_expires_at=now()-interval '1 second' where id=$1", [
    monitor.id,
  ]);
  assert.equal((await request('GET', monitorPath)).challenge, null);
  const renewed = await request('POST', monitorPath + '/verify');
  assert.equal(renewed.verification, 'pending');
  assert.ok(renewed.challenge && renewed.challenge !== moved.challenge);
  const checks = monitorPath + '/checks';
  await request('GET', checks, undefined, 403, viewer);
  await request('GET', checks, undefined, 404, outside);
  await request('GET', checks + '?limit=101', undefined, 400);
  assert.deepEqual(await request('GET', checks), { items: [], next_cursor: null });
  for (const code of [503, renewed.expected_code]) {
    await db.query('update status_monitors set next_due_at=clock_timestamp() where id=$1', [monitor.id]);
    await db.query('select wp_status.schedule()');
    const {
      rows: [{ job }],
    } = await db.query('select wp_status.claim() job');
    await db.query('select wp_status.authorize($1,$2)', [job.id, job.token]);
    const outcome = code === job.expected ? 'ok' : 'unexpected_code';
    const {
      rows: [{ ok }],
    } = await db.query('select wp_status.complete($1,$2,$3,$4,27) ok', [job.id, job.token, outcome, code]);
    assert.equal(ok, true);
  }
  assert.equal((await request('GET', monitorPath)).verification, 'verified');
  const latest = await request('GET', checks + '?limit=1');
  assert.equal(latest.items[0].outcome, 'ok');
  assert.equal(latest.items[0].latency_ms, 27);
  assert.equal(latest.next_cursor, latest.items[0].id);
  const previous = await request('GET', checks + '?cursor=' + latest.next_cursor);
  assert.equal(previous.items[0].http_code, 503);
  assert.equal(previous.items[0].outcome, 'unexpected_code');
  assert.equal(previous.next_cursor, null);
  assert.doesNotMatch(JSON.stringify(previous), /body|target|challenge|token/);
  await request('POST', path + '/publish');
  const snapshot = async () => (await db.query("select status_snapshot('example','summary',25,null) v")).rows[0].v;
  assert.equal((await snapshot()).status, 'operational');
  await request('PATCH', monitorPath, { targetUrl: 'https://third.example.test/' });
  await db.query('select wp_status.schedule()');
  const pending = (await db.query('select wp_status.claim() job')).rows[0].job;
  await db.query('select wp_status.authorize($1,$2)', [pending.id, pending.token]);
  assert.equal((await snapshot()).status, 'unknown');
  assert.equal((await snapshot()).last_observation_at, null);
  await request('POST', path + '/unpublish');
  await request('DELETE', monitorPath);
  await request('GET', monitorPath, undefined, 404);
  const other = await request('POST', 'pages', { ...draft, slug: 'other' }, 201);
  const foreign = await request('POST', 'pages/' + other.id + '/components', { name: 'Unrelated' }, 201);
  const event = {
    pageId: page.id,
    title: 'Delay',
    severity: 'major',
    componentIds: [component.id],
    visible: true,
  };
  await request('POST', 'incidents', { ...event, componentIds: [foreign.id] }, 400);
  const incident = await request('POST', 'incidents', event, 201);
  const incidentPath = 'incidents/' + incident.id;
  await request('PATCH', incidentPath, { state: 'resolved' }, 409);
  await request('PATCH', incidentPath, { componentIds: [foreign.id] }, 400);
  await request('GET', incidentPath, undefined, 403, viewer);
  const updates = await Promise.all([
    request(
      'POST',
      incidentPath + '/updates',
      { message: 'Checking', internalNote: 'private text', visible: true },
      201,
    ),
    request('POST', incidentPath + '/updates', { internalNote: 'another private note' }, 201),
  ]);
  assert.deepEqual(updates.map((u) => u.sequence).sort(), [1, 2]);
  assert.deepEqual(
    (await request('GET', incidentPath)).updates.map((u) => u.sequence),
    [1, 2],
  );
  await request('POST', incidentPath + '/updates', { visible: true, internalNote: 'private' }, 400);
  for (const state of ['identified', 'monitoring', 'resolved']) {
    const changed = await request('PATCH', incidentPath, { state });
    assert.equal(changed.state, state);
    assert.equal(Boolean(changed.resolved_at), state === 'resolved');
  }
  await request('PATCH', incidentPath, { state: 'identified' }, 409);
  const service = {
    title: 'Planned work',
    componentIds: [component.id],
    visible: true,
    startsAt: new Date(Date.now() + 3600000).toISOString(),
    endsAt: new Date(Date.now() + 7200000).toISOString(),
  };
  await request('POST', path + '/maintenance', { ...service, componentIds: [foreign.id] }, 400);
  await request('POST', path + '/maintenance', { ...service, endsAt: service.startsAt }, 400);
  const maintenance = await request('POST', path + '/maintenance', service, 201);
  await request('PATCH', 'maintenance/' + maintenance.id, { endsAt: new Date(0).toISOString() }, 400);
  assert.equal((await request('GET', path + '/maintenance')).length, 1);
  const visit = (suffix = '', etag, slug = 'example') =>
    fetch(root + 'public/status/' + slug + suffix, {
      headers: etag ? { 'If-None-Match': etag, 'Cache-Control': 'max-age=0' } : {},
    });
  for (const suffix of ['', '/components', '/maintenance', '/incidents', '/history', '/site']) {
    const draftRead = await visit(suffix);
    assert.equal(draftRead.status, 404);
    assert.deepEqual(await draftRead.json(), await (await visit(suffix, null, 'missing')).json());
  }
  assert.equal((await request('POST', path + '/publish')).published, true);
  const summary = await visit();
  assert.equal(summary.status, 200);
  assert.match(summary.headers.get('cache-control'), /must-revalidate/);
  const tag = summary.headers.get('etag');
  assert.ok(tag);
  assert.deepEqual((await summary.json()).data, {
    name: 'Service health',
    slug: 'example',
    color: null,
    status: 'unknown',
    last_observation_at: null,
  });
  const read = async (suffix) => {
    const response = await visit(suffix);
    assert.equal(response.status, 200, suffix);
    return (await response.json()).data.items;
  };
  assert.deepEqual(await read('/history'), []);
  assert.equal((await read('/maintenance'))[0].title, service.title);
  const published = await read('/incidents');
  assert.equal(published[0].updates.length, 1);
  assert.deepEqual(Object.keys(published[0].updates[0]).sort(), ['created_at', 'message']);
  const hidden = await request('POST', path + '/components', { name: 'Private' }, 201);
  await request(
    'POST',
    'incidents',
    { ...event, title: 'Hidden failure', componentIds: [component.id, hidden.id] },
    201,
  );
  assert.deepEqual(await read('/incidents'), published);
  assert.equal((await read('/components')).length, 1);
  const site = await visit('/site');
  assert.equal(site.status, 200);
  const htmlData = (await site.json()).data;
  assert.equal(htmlData.components.items.length, 1);
  assert.equal(htmlData.incidents.items[0].updates[0].message, 'Checking');
  assert.doesNotMatch(
    JSON.stringify(htmlData),
    /private text|private note|Hidden failure|internal_note|organization_id|target_url/,
  );
  assert.equal((await visit('/site?incidents=invalid')).status, 400);
  assert.equal((await visit('/site?components=' + foreign.id)).status, 400);
  assert.equal((await visit('', tag)).status, 304);
  await db.query('update users set custom_limits=null where id=(select owner_id from organizations where id=$1)', [
    org,
  ]);
  assert.equal((await visit('', tag)).status, 404);
  await db.query('update users set custom_limits=$2 where id=(select owner_id from organizations where id=$1)', [
    org,
    policy,
  ]);
  const active = await request('POST', 'incidents', { ...event, title: 'Confirmed' }, 201);
  await request('DELETE', 'components/' + component.id, undefined, 409);
  assert.equal((await (await visit()).json()).data.status, 'partial_outage');
  const first = (await (await visit('/incidents?limit=1')).json()).data;
  assert.equal(first.next_cursor, active.id);
  assert.deepEqual(await read('/incidents?cursor=' + first.next_cursor), published);
  assert.equal((await visit('/incidents?limit=101')).status, 400);
  assert.equal((await visit('/components?cursor=' + foreign.id)).status, 400);
  await request('PATCH', path, { slug: 'renamed' });
  assert.equal((await visit('/site', site.headers.get('etag'))).status, 404);
  assert.equal((await visit('', tag)).status, 404);
  const current = await visit('', null, 'renamed');
  assert.equal(current.status, 200);
  assert.equal((await request('POST', path + '/unpublish')).published, false);
  assert.equal((await visit('', current.headers.get('etag'), 'renamed')).status, 404);
  await request('DELETE', 'maintenance/' + maintenance.id);
  assert.deepEqual(await request('GET', path + '/maintenance'), []);
  await request('POST', path + '/publish');
  await request('DELETE', path);
  assert.equal((await visit('', current.headers.get('etag'), 'renamed')).status, 404);
  await request('GET', path, undefined, 404);
  await request('GET', 'components/' + component.id, undefined, 404);
  let limited;
  for (let i = 0; i < 121; i++) {
    limited = await visit('/components?limit=0');
    if (limited.status === 429) break;
    assert.equal(limited.status, 400);
  }
  assert.equal(limited.status, 429);
  const audit = await db.query("select metadata from audit_logs where action like 'status.%'");
  assert.ok(audit.rowCount >= 8);
  for (const { metadata } of audit.rows) assert.deepEqual(Object.keys(metadata), ['page_id']);
  await db.query('delete from organizations where id=$1', [org]);
  for (const table of [
    'status_pages',
    'status_components',
    'status_incidents',
    'status_incident_updates',
    'status_incident_components',
  ]) {
    assert.equal((await db.query('select 1 from ' + table)).rowCount, 0);
  }
});
