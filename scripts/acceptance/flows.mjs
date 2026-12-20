// Piped into the isolated API container. Never log credentials, bodies or invitation URLs.
import { createHmac } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { lookup } from 'node:dns/promises';
import { readFile, unlink } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';

const env = process.env;
assert.equal(env.NODE_ENV, 'test');
assert.equal(env.SUPABASE_URL, 'http://gateway');
assert.equal(env.BILLING_HOLD, 'true');
assert.equal(env.BILLING_ENABLED, 'false');
const cloud = env.CLOUD_MODE === 'true';
const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
async function ready(url, pattern) {
  // Vite allows IP hosts but rejects unlisted service names.
  const target = new URL(url);
  target.hostname = (await lookup(target.hostname, { family: 4 })).address;
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(target, { signal: AbortSignal.timeout(4000) });
      if (response.ok && pattern.test(await response.text())) return;
    } catch { /* container may still be starting */ }
    await delay(500);
  }
  throw Error('Unavailable local service ' + url);
}

async function api(path, token, body, expected = 200, method = body ? 'POST' : 'GET', extra = {}) {
  const res = await fetch('http://proxy:8088/api/v1' + path, {
    method, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest',
      ...(token ? { Authorization: 'Bearer ' + token } : {}), ...extra },
  });
  const data = await res.json();
  const label = path.includes('/invitations/') ? 'invitation response' : path;
  if (Array.isArray(expected)) {
    assert.ok(expected.includes(res.status), method + ' ' + label + ' unexpected status ' + res.status);
    return { status: res.status, data };
  }
  assert.equal(res.status, expected, method + ' ' + label + ' status ' + res.status +
    ' expected ' + expected + ' code ' + (data.code ?? 'none'));
  return data;
}

async function register(name) {
  const credentials = { name, email: name.toLowerCase() + '@example.test', password: 'Local-Dummy-Pass-188' };
  await api('/auth/register', null, credentials, 201);
  const code = await readFile('/tmp/fixture-mail', 'utf8');
  await unlink('/tmp/fixture-mail');
  await api('/auth/verify-email', null, { email: credentials.email, code });
  const session = await api('/auth/login', null, credentials);
  assert.ok(session.token && session.user.id);
  assert.equal((await api('/auth/session', session.token)).authenticated, true);
  return session;
}

await Promise.all([
  ready('http://peer:3000/health', /webpulse-server/),
  ready('http://gateway/rest/v1/', /swagger|openapi/),
  ready('http://web-v1:5173/', /id="root"/),
  ready('http://web-v2:5175/', /id="root"/),
  ready('http://marketing:5174/pricing', /id="root"/),
  ready('http://tracker-cdn:8080/health', /ok/),
  ready('http://marketing:5174/tracker.js', /tracker/),
  ready('http://proxy:8088/health', /webpulse-server/),
]);
console.log('Ready: database gateway, proxy, API, dashboards, marketing, trackers');
const meta = await api('/meta');
assert.equal(meta.cloudMode, cloud);
assert.equal(meta.billingEnabled, false);
assert.equal(meta.promotionsEnabled, false);
const owner = await register('Owner');
const member = await register('Member');
// Non-null JWT subject and an unauthenticated caller must both be denied service RPCs.
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const payload = encode({ alg: 'HS256', typ: 'JWT' }) + '.' +
  encode({ role: 'authenticated', sub: member.user.id, exp: Math.floor(Date.now() / 1000) + 120 });
const signature = createHmac('sha256', env.TEST_REST_SECRET).update(payload).digest('base64url');
for (const bearer of [null, payload + '.' + signature]) {
  const response = await fetch('http://gateway/rest/v1/rpc/list_accessible_projects', {
    method: 'POST', headers: { 'Content-Type': 'application/json',
      ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) },
    body: JSON.stringify({ p_user: owner.user.id }),
  });
  assert.equal(response.status, bearer ? 403 : 401);
  assert.equal((await response.json()).code, '42501');
}
const auth = owner.token;
const viewer = member.token;
// The Compose dashboards share a hostname. Nano must still reach V1 while
// the Beta origin is gated even when the client sends no surface header.
await api('/projects', auth, null, 200, 'GET', { Origin: 'http://localhost:5173' });
await api('/projects', auth, null, cloud ? 403 : 200, 'GET', { Origin: 'http://localhost:5175' });
assert.equal((await api('/payment/order', auth, { planId: 'pro' }, 503)).code, 'BILLING_DISABLED');
if (cloud) await api('/payment/history', auth);
else await api('/plans', auth, null, 403);
console.log('Passed registration, verification, login, sessions, edition and billing hold');
const project = await api('/projects', auth, { name: 'LocalAcceptance' }, 201);
assert.ok(project.id && project.tracking_id);
const path = '/projects/' + project.id;
const ownerDetail = await api(path, auth);
assert.equal(ownerDetail.id, project.id);
assert.equal(ownerDetail.is_public_shared, false);
assert.equal((await api('/projects', auth))[0].isOwner, true);
assert.deepEqual(await api('/projects', viewer), []);
await api(path, viewer, null, 404);
if (cloud) {
  await api('/projects', auth, { name: 'AboveNanoLimit' }, 403);
  const change = await db.from('users').update({ plan: 'pro' }).eq('id', owner.user.id).select('id').single();
  assert.equal(change.error?.code, undefined);
}
const betaHeaders = { 'X-WebPulse-App': 'v2_beta' };
await api('/projects', auth, null, 200, 'GET', betaHeaders);
await api('/projects', viewer, null, cloud ? 403 : 200, 'GET', betaHeaders);
const invite = email => api(path + '/members', auth, { email, role: 'viewer' }, [201, 403, 409]);
const cancel = (id, expected) => api(path + '/invitations/' + id, auth, null, expected, 'DELETE');
const invitations = await Promise.all([invite('member@example.test'), invite('MEMBER@example.test')]);
assert.deepEqual(invitations.map(r => r.status).sort(), [201, 409]);
const invitation = invitations.find(r => r.status === 201).data;
if (cloud) {
  const lastSeat = await Promise.all([invite('one@example.test'), invite('two@example.test')]);
  assert.deepEqual(lastSeat.map(r => r.status).sort(), [201, 403]);
  await cancel(lastSeat.find(r => r.status === 201).data.invitation.id, 200);
}
const accept = '/projects/invitations/' + invitation.inviteToken + '/accept';
await api(accept, auth, {}, 403);
await api(accept, viewer, {}, 503);
assert.deepEqual(await api('/projects', viewer), []);
assert.equal((await api(path + '/members', auth)).invitations[0].id, invitation.invitation.id);
const responses = await Promise.all([1, 2].map(() => api(accept, viewer, {}, [200, 400])));
assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]);
const joined = responses.find(r => r.status === 200).data;
await cancel(invitation.invitation.id, 400);
await api(accept.replace('/accept', '/reject'), viewer, {}, 400);
assert.equal(joined.role, 'viewer');
await api(accept, viewer, {}, 400);
assert.equal((await api('/projects', viewer))[0].memberRole, 'viewer');
const detail = await api(path, viewer);
assert.equal(detail.isOwner, false);
assert.ok(!('share_token' in detail));
await api(path, viewer, null, 403, 'DELETE');
await api(path + '/api-keys', viewer, null, 403);
console.log('Passed project creation, isolation, membership, discovery and denied writes');
const event = { event: 'page_view', tracking_id: project.tracking_id, url: 'https://local.example.test/start',
  event_id: 'evt-acceptance-123', session_id: 'session-acceptance-123' };
for (const payload of [event, event, { ...event, event: 'custom', event_name: 'local_signup', event_id: 'evt-custom-123' }]) {
  await api('/track/events', null, payload, 200, 'POST', {
    'Content-Type': 'text/plain;charset=UTF-8', Origin: 'https://local.example.test',
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
  });
}
const overview = await api(path + '/analytics/overview', viewer);
assert.equal(overview.totalPageViews, 1);
assert.equal(overview.customEvents, 1);
const ownerUsage = await api('/usage', auth);
assert.equal(ownerUsage.projectCount, 1);
assert.equal(ownerUsage.totalViews, 2);
assert.equal((await api('/usage', viewer)).projectCount, 0);
console.log('Passed page view, duplicate suppression, custom event, shared analytics and ownership counts');
const csv = await fetch('http://proxy:8088/api/v1' + path + '/analytics/export?format=csv', {
  headers: { Authorization: 'Bearer ' + auth },
});
assert.equal(csv.status, 200);
assert.match(csv.headers.get('content-type'), /csv/);
assert.ok((await csv.text()).trim().split('\n').length > 1);
// Run the actual browser bundle from the CDN, forwarding its fetch to the local proxy.
const scriptUrl = 'https://gateway/tracker.js';
const collector = 'http://proxy:8088/api/v1';
const sent = [];
const localWindow = { location: { href: 'https://local.example.test/sdk' }, crypto, addEventListener() {} };
const browserFetch = (url, options) => {
  assert.equal(url, collector + '/track/events');
  const response = fetch(url, { ...options, headers: { ...options.headers, 'Accept-Language': 'en-US',
    Origin: 'https://local.example.test', 'User-Agent': 'Mozilla/5.0 LocalFixture' } });
  sent.push(response);
  return response;
};
localWindow.fetch = browserFetch;
const bundle = await readFile('/app/packages/tracker/dist/tracker.js', 'utf8');
const served = await fetch(scriptUrl, { redirect: 'error' });
assert.ok(served.ok && await served.text() === bundle, 'CDN bundle differs from local build');
runInNewContext(bundle, {
  window: localWindow, navigator: { userAgent: 'Mozilla/5.0 LocalFixture' }, URL, Blob, fetch: browserFetch,
  document: { title: 'Local', referrer: '', currentScript: { src: scriptUrl,
    getAttribute: key => ({ 'data-site': project.tracking_id, 'data-api': collector })[key] ?? null } },
}, { timeout: 2000 });
assert.equal(sent.length, 1);
assert.ok((await sent[0]).ok);
assert.equal((await api(path + '/analytics/overview', auth)).totalPageViews, 2);
assert.equal((await api('/usage', auth)).totalViews, 3);
console.log('Passed CSV export and live tracker bundle to analytics');
const keyPath = path + '/api-keys';
const created = await api(keyPath, auth, { name: 'Fixture' }, 201);
assert.ok(created.apiKey && !created.key.key_hash);
await api(keyPath + '/' + created.key.id + '/rotate', auth, {}, 503);
await api(keyPath + '/' + created.key.id, auth, null, 503, 'DELETE');
const afterFailure = (await api(keyPath, auth)).keys;
assert.equal(afterFailure.length, 1);
assert.equal(afterFailure[0].revoked_at, null);
const rotate = keyPath + '/' + created.key.id + '/rotate';
await api(rotate, auth, {}, 503);
const rolledBack = (await api(keyPath, auth)).keys;
assert.equal(rolledBack.length, 1);
assert.equal(rolledBack[0].id, created.key.id);
assert.equal(rolledBack[0].revoked_at, null);
const rotations = await Promise.all([1, 2].map(() => api(rotate, auth, {}, [201, 404])));
assert.deepEqual(rotations.map(r => r.status).sort(), [201, 404]);
const rotated = rotations.find(r => r.status === 201).data;
assert.ok(rotated.apiKey && !rotated.key.key_hash);
assert.equal((await api(keyPath, auth)).keys.filter(k => !k.revoked_at).length, 1);
await api(keyPath + '/' + rotated.key.id, auth, null, 200, 'DELETE');
const { keys } = await api(keyPath, auth);
assert.ok(keys.length === 2 && keys.every(k => k.revoked_at && !k.key_hash));
// All mutations use proxy -> server. The WebSocket terminates on a separate API.
const { Server } = await import('socket.io');
const { configureAdapter } = await import('./packages/server/src/socket/adapter.js');
const observer = new Server();
const closeObserver = await configureAdapter(observer, { socketUrl: env.WP_SOCKET_REDIS_URL, tier: 'development' });
const room = 'project_' + project.id + ':member:' + joined.member.id;
const socket = new WebSocket('ws://peer:3000/socket.io/?EIO=4&transport=websocket');
let events = 0;
let exposedAddress = false;
let ack;
socket.onmessage = ({ data }) => {
  if (data.startsWith('0')) socket.send('40' + JSON.stringify({ token: viewer }));
  if (data.startsWith('40')) socket.send('421' + JSON.stringify(['join_project', project.id]));
  if (data.startsWith('431')) ack = JSON.parse(data.slice(3))[0];
  if (data.startsWith('42') && JSON.parse(data.slice(2))[0] === 'activity_new') {
    events++;
    if (data.includes('pending@example.test')) exposedAddress = true;
  }
  if (data === '2') socket.send('3');
};
try {
  for (let i = 0; i < 100 && !ack; i++) await delay(50);
  assert.equal(ack?.success, true);
  assert.equal(await observer.of('/').adapter.serverCount(), 3);
  assert.equal((await observer.in(room).fetchSockets()).length, 1);
  await api(path + '/members/' + joined.member.id, auth, null, 503, 'DELETE');
  assert.equal((await api(path, viewer)).isOwner, false);
  await api(path + '/members', auth, { email: 'pending@example.test', role: 'viewer' }, 201);
  assert.equal((await api(path + '/members', auth)).invitations.length, 1);
  assert.equal((await api(path + '/members', viewer)).invitations.length, 0);
  for (let i = 0; i < 50 && !events; i++) await delay(50);
  assert.equal(events, 1);
  assert.equal(exposedAddress, false);
  const history = await api('/activity/' + project.id, viewer);
  assert.equal(JSON.stringify(history).includes('pending@example.test'), false);
  assert.ok(!history.logs.some(log => log.action === 'team.invitation_created'));
  const before = events;
  await api(path + '/members/' + joined.member.id, auth, null, 200, 'DELETE');
  await api(path + '/members', auth, { email: 'more@example.test', role: 'viewer' }, 201);
  await delay(300);
  assert.equal(socket.readyState, WebSocket.OPEN);
  assert.equal(events, before);
  assert.equal((await observer.in(room).fetchSockets()).length, 0);
  ack = null;
  socket.send('421' + JSON.stringify(['join_project', project.id]));
  for (let i = 0; i < 100 && !ack; i++) await delay(50);
  assert.equal(ack?.error, 'UNAUTHORIZED');
} finally {
  socket.close();
  closeObserver();
}
console.log('Passed cross-node activity, failed writes, invitation privacy, remote room eviction and denied rejoin');
assert.deepEqual(await api('/projects', viewer), []);
await api(path + '/analytics/overview', viewer, null, 404);
for (const pending of (await api(path + '/members', auth)).invitations) await cancel(pending.id, 200);
const contested = (await invite('member@example.test')).data;
const action = '/projects/invitations/' + contested.inviteToken;
const decisions = await Promise.all([
  api(action + '/accept', viewer, {}, [200, 400]),
  api(action + '/reject', viewer, {}, [200, 400]),
  cancel(contested.invitation.id, [200, 400]),
]);
assert.deepEqual(decisions.map(r => r.status).sort(), [200, 400, 400]);
const final = await db.from('project_invitations').select('status').eq('id', contested.invitation.id).single();
assert.equal(final.data?.status, ['accepted', 'rejected', 'revoked'][decisions.findIndex(r => r.status === 200)]);
assert.equal((await api('/projects', viewer)).length, decisions[0].status === 200 ? 1 : 0);
console.log('Passed concurrent invitation decisions, seat reservations, failed final writes and concurrent rotation');
await api(path, auth, null, 200, 'DELETE');
assert.deepEqual(await api('/projects', auth), []);
for (const token of [auth, viewer]) {
  await api('/auth/logout', token, {});
  assert.equal((await api('/auth/session', token)).authenticated, false);
}
await api('/auth/forgot-password', null, { email: 'member@example.test' });
let resetLink;
for (let i = 0; i < 100 && !resetLink; i++) {
  await delay(50);
  resetLink = await readFile('/tmp/fixture-reset', 'utf8').catch(() => null);
}
assert.ok(resetLink);
await unlink('/tmp/fixture-reset');
const reset = { token: new URL(resetLink).searchParams.get('token'), password: 'New-Dummy-Pass-335' };
await api('/auth/reset-password', null, reset);
await api('/auth/reset-password', null, reset, 400);
const renewed = await api('/auth/login', null, { email: 'member@example.test', password: reset.password });
await api('/auth/logout', renewed.token, {});
console.log('Passed password reset, replay rejection and login with replacement password');
console.log('Passed API key lifecycle, membership revocation, project deletion and session revocation');
