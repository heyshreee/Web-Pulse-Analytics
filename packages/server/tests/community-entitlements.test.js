import { projectRpc, eventRpc } from './quota-fixtures.js';
import './provider-fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-secret';
process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_KEY = 'test-only-service-key';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.FRONTEND_URLS = 'http://localhost:5173';
delete process.env.CLOUD_MODE;
delete process.env.RAZORPAY_KEY_ID;
delete process.env.RAZORPAY_KEY_SECRET;

const { env } = await import('../src/config/env.js');
const { default: supabase } = await import('../src/config/supabase.js');
const { default: createApp } = await import('../src/app.js');
const { generateToken } = await import('../src/utils/jwt.js');
const { resolveEntitlementPolicy } = await import('../src/services/entitlementPolicy.js');
const { default: usageService } = await import('../src/services/usage.service.js');
const { cleanupExpiredData } = await import('../src/services/retention.service.js');
const { registerOrigin } = await import('../src/services/origin.service.js');
const { consumeIngestionToken, __resetPlanRateLimiters } = await import('../src/middlewares/rateLimiter.js');

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const OUTSIDER_ID = '33333333-3333-4333-8333-333333333333';
const PROJ_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';

function createCommunityDb() {
  const projects = [
    { id: PROJ_1, user_id: OWNER_ID, owner_id: OWNER_ID, name: 'proj-1', tracking_id: 'WP-1', created_at: new Date().toISOString() },
  ];
  const users = [
    { id: OWNER_ID, email: 'owner@example.org', name: 'Community Owner', is_verified: true },
    { id: OUTSIDER_ID, email: 'outsider@example.org', name: 'Outsider', is_verified: true },
  ];
  const sessions = [
    { id: 's1', token_id: 'sess-owner', user_id: OWNER_ID, purpose: 'session', expires_at: new Date(Date.now() + 86400_000).toISOString(), revoked_at: null },
    { id: 's2', token_id: 'sess-outsider', user_id: OUTSIDER_ID, purpose: 'session', expires_at: new Date(Date.now() + 86400_000).toISOString(), revoked_at: null },
  ];
  const origins = [];
  const ingestedEvents = [];
  const usages = [];
  const notifications = [];
  const projectSettings = new Map();
  const queriedTables = [];
  const deletedRows = [];

  return {
    projects,
    origins,
    usages,
    notifications,
    projectSettings,
    queriedTables,
    deletedRows,
    async rpc(name, args) {
      if (name === 'create_project_with_quota') return projectRpc({ projects, users }, args);
      if (name === 'consume_monthly_event_quota_v2') return eventRpc({ projects, usages, ingested_events: ingestedEvents }, args);
      if (name === 'cleanup_expired_analytics_v2') {
        assert.equal(args.p_enforce_plan_ceiling, false);
        for (const [id, settings] of projectSettings) if (settings.retention_days > 0) deletedRows.push(id);
        return { data: { page_views_deleted: deletedRows.length } };
      }
      throw new Error(name);
    },
    from(table) {
      queriedTables.push(table);
      const state = { filters: [], cols: '*', isDelete: false };
      const chain = {
        select(cols) { state.cols = cols || '*'; return chain; },
        insert(payload) {
          const rows = Array.isArray(payload) ? payload : [payload];
          if (table === 'projects') {
            const row = { id: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${projects.length + 1}`, owner_id: rows[0].user_id, created_at: new Date().toISOString(), ...rows[0] };
            projects.push(row);
            state.inserted = row;
          } else if (table === 'project_origins') {
            const row = { id: `orig-${origins.length + 1}`, ...rows[0] };
            origins.push(row);
            state.inserted = row;
          } else if (table === 'ingested_events') {
            const exists = ingestedEvents.find((e) => e.project_id === rows[0].project_id && e.event_id === rows[0].event_id);
            if (exists) {
              state.insertError = { code: '23505', message: 'duplicate' };
              return chain;
            }
            ingestedEvents.push(rows[0]);
            state.inserted = rows[0];
          } else if (table === 'usages') {
            usages.push(rows[0]);
            state.inserted = rows[0];
          } else if (table === 'notifications') {
            notifications.push(rows[0]);
            state.inserted = rows[0];
          } else {
            state.inserted = rows[0];
          }
          return chain;
        },
        update(payload) {
          state.updatePayload = payload;
          if (table === 'usages') {
            const row = usages.find((u) => state.filters.every(([c, v]) => u[c] === v));
            if (row) Object.assign(row, payload);
          }
          return chain;
        },
        upsert(payload) { state.inserted = Array.isArray(payload) ? payload[0] : payload; return chain; },
        delete() { state.isDelete = true; return chain; },
        eq(col, val) { state.filters.push([col, val]); return chain; },
        in() { return chain; },
        is() { return chain; },
        not() { return chain; },
        lt(col, val) { state.lt = [col, val]; return chain; },
        gte() { return chain; },
        order() { return chain; },
        limit() { return chain; },
        single: async () => {
          if (state.insertError) return { data: null, error: state.insertError };
          if (state.inserted) return { data: state.inserted, error: null };
          if (table === 'users') {
            const user = users.find((u) => state.filters.every(([c, v]) => u[c] === v));
            if (!user) return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
            const copy = { ...user };
            if (state.cols && state.cols.includes('plan')) {
              throw new Error('Community mode should not select commercial users.plan during auth/usage');
            }
            return { data: copy, error: null };
          }
          return { data: null, error: null };
        },
        maybeSingle: async () => {
          if (table === 'users') {
            const user = users.find((u) => state.filters.every(([c, v]) => u[c] === v));
            return { data: user || null, error: null };
          }
          if (table === 'user_sessions') {
            const match = sessions.find((s) => state.filters.every(([c, v]) => s[c] === v));
            return { data: match || null, error: null };
          }
          if (table === 'project_settings') {
            const pid = state.filters.find(([c]) => c === 'project_id')?.[1];
            return { data: projectSettings.get(pid) || null, error: null };
          }
          if (table === 'ingested_events') {
            const pid = state.filters.find(([c]) => c === 'project_id')?.[1];
            const eid = state.filters.find(([c]) => c === 'event_id')?.[1];
            return { data: ingestedEvents.find((e) => e.project_id === pid && e.event_id === eid) || null, error: null };
          }
          if (table === 'usages') {
            const pid = state.filters.find(([c]) => c === 'project_id')?.[1];
            const month = state.filters.find(([c]) => c === 'month')?.[1];
            return { data: usages.find((u) => u.project_id === pid && u.month === month) || null, error: null };
          }
          return { data: null, error: null };
        },
        then(resolve) {
          if (state.insertError) return resolve({ data: null, error: state.insertError });
          if (state.isDelete) {
            const pid = state.filters.find(([c]) => c === 'project_id')?.[1];
            deletedRows.push({ table, pid, lt: state.lt });
            return resolve({ data: [{ id: 'del-1' }], error: null });
          }
          if (table === 'projects') {
            const matched = projects.filter((p) => state.filters.every(([c, v]) => p[c] === v));
            return resolve({ data: matched, count: matched.length, error: null });
          }
          if (table === 'project_origins') {
            const pid = state.filters.find(([c]) => c === 'project_id')?.[1];
            const matched = pid ? origins.filter((o) => o.project_id === pid) : origins;
            return resolve({ data: matched, count: matched.length, error: null });
          }
          if (table === 'usages') {
            return resolve({ data: usages, error: null });
          }
          return resolve({ data: [], count: 0, error: null });
        },
      };
      return chain;
    },
  };
}

const startServer = async (t) => {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => {
    server.closeAllConnections?.();
    return new Promise((resolve) => server.close(resolve));
  });
  return `http://127.0.0.1:${server.address().port}`;
};

test('resolveEntitlementPolicy returns Community policy (null plan, no fake Enterprise) vs Cloud canonical plans', () => {
  assert.equal(env.cloudMode, false);
  const communityPolicy = resolveEntitlementPolicy({ plan: 'nano' }, { cloudMode: false });
  assert.equal(communityPolicy.edition, 'community');
  assert.equal(communityPolicy.plan_id, null);
  assert.equal(communityPolicy.commercialLimits, false);
  assert.equal(communityPolicy.limits.projects, null);
  assert.equal(communityPolicy.limits.monthly_events, null);
  assert.equal(communityPolicy.access.v2_beta, true);
  assert.equal(communityPolicy.access.alpha, true);

  const cloudNano = resolveEntitlementPolicy({}, { cloudMode: true });
  assert.equal(cloudNano.edition, 'cloud');
  assert.equal(cloudNano.plan_id, 'nano');
  assert.equal(cloudNano.commercialLimits, true);
  assert.equal(cloudNano.limits.projects, 1);
  assert.equal(cloudNano.access.v2_beta, false);
});

test('Community Mode: unlimited projects/origins/events/team/V2/Alpha, disabled commercial routes, and preserved security boundaries', async (t) => {
  __resetPlanRateLimiters();
  const db = createCommunityDb();
  t.mock.method(supabase, 'from', db.from.bind(db));
  t.mock.method(supabase, 'rpc', db.rpc.bind(db));

  const base = await startServer(t);
  const ownerToken = generateToken(OWNER_ID, { tokenId: 'sess-owner' });
  const outsiderToken = generateToken(OUTSIDER_ID, { tokenId: 'sess-outsider' });

  // 1. Auth required
  const unauthRes = await fetch(`${base}/api/v1/usage`);
  assert.equal(unauthRes.status, 401);

  // 2. Usage returns null commercial limits (no Infinity, no fake Enterprise)
  const usageRes = await fetch(`${base}/api/v1/usage`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(usageRes.status, 200);
  const usageBody = await usageRes.json();
  assert.equal(usageBody.edition, 'community');
  assert.equal(usageBody.plan, null);
  assert.equal(usageBody.projectLimit, null);
  assert.equal(usageBody.monthlyLimit, null);
  assert.equal(usageBody.storageLimit, null);

  // 3. Create multiple projects without commercial cap or plan-limit notifications
  for (const name of ['proj-2', 'proj-3', 'proj-4']) {
    const createRes = await fetch(`${base}/api/v1/projects`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        allowedOrigins: 'https://a.example.org,https://b.example.org,https://c.example.org,https://d.example.org',
      }),
    });
    assert.equal(createRes.status, 201);
  }
  assert.ok(!db.notifications.some((n) => n.title === 'Plan Limit Reached'));

  // 4. Register >3 origins while preserving duplicate origin validation
  for (const orig of ['https://o1.example.org', 'https://o2.example.org', 'https://o3.example.org', 'https://o4.example.org']) {
    await registerOrigin({ projectId: PROJ_1, userId: OWNER_ID, rawOrigin: orig });
  }
  await assert.rejects(
    registerOrigin({ projectId: PROJ_1, userId: OWNER_ID, rawOrigin: 'https://o1.example.org' }),
    /already registered/
  );

  // 5. Event quota consumption allows unlimited events while keeping event_id deduplication and operational rate ceiling
  const first = await usageService.consumeEventQuota(OWNER_ID, PROJ_1, 'evt-1');
  assert.equal(first.allowed, true);
  assert.equal(first.duplicate, false);
  assert.equal(first.monthlyLimit, null);
  const dup = await usageService.consumeEventQuota(OWNER_ID, PROJ_1, 'evt-1');
  assert.equal(dup.allowed, true);
  assert.equal(dup.duplicate, true);
  const tokenCheck = consumeIngestionToken({ bucketKey: `project:${PROJ_1}` });
  assert.equal(tokenCheck.allowed, true);
  assert.equal(tokenCheck.limit, env.communityIngestionEps);

  // 6. V2 Beta and Alpha surface access allowed without a plan
  const surfRes = await fetch(`${base}/api/v1/auth/surface-access?surface=v2_beta`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(surfRes.status, 200);
  const surfBody = await surfRes.json();
  assert.equal(surfBody.allowed, true);
  assert.equal(surfBody.edition, 'community');
  assert.equal(surfBody.plan, null);

  const alphaRes = await fetch(`${base}/api/v1/alpha/features`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(alphaRes.status, 200);

  // 7. Team membership removes seat limit while blocking outsiders and owner role escalation
  const membersRes = await fetch(`${base}/api/v1/projects/${PROJ_1}/members`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(membersRes.status, 200);
  const membersBody = await membersRes.json();
  assert.equal(membersBody.limit, null);
  assert.equal(membersBody.canInvite, true);

  const outsiderMembers = await fetch(`${base}/api/v1/projects/${PROJ_1}/members`, {
    headers: { Authorization: `Bearer ${outsiderToken}` },
  });
  assert.ok([403, 404].includes(outsiderMembers.status));

  const escalateRes = await fetch(`${base}/api/v1/projects/${PROJ_1}/members/invite`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'new@example.org', role: 'owner' }),
  });
  assert.equal(escalateRes.status, 400);

  // 8. Commercial billing/plans routes disabled with structured errors
  for (const [method, path, body] of [
    ['GET', '/api/v1/plans', null],
    ['GET', '/api/v1/admin/coupons', null],
    ['POST', '/api/v1/payment/offers/test/claim', {}],
    ['POST', '/api/v1/payment/webhook', { event: 'payment.captured' }],
    ['POST', '/api/v1/payment/promo/validate', { planId: 'pro', couponCode: 'SAVE' }],
    ['POST', '/api/v1/payment/order', { planId: 'lite' }],
  ]) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    assert.equal(res.status, method === 'POST' ? 503 : 403);
    const json = await res.json();
    assert.equal(json.success, false);
    assert.equal(json.code, method === 'POST' ? 'BILLING_DISABLED' : 'EDITION_FEATURE_DISABLED');
  }

  const { createSharedReport } = await import('../src/services/share.service.js');
  const shared = await createSharedReport({ project: db.projects[0], user: { id: OWNER_ID }, body: { range: '30d' } });
  assert.match(shared.share_token, /^[a-f0-9]{64}$/);
  assert.equal(shared.report.range_key, '30d');
  assert.ok(shared.report.snapshot_data);
  assert.equal(shared.quota.limit, null);

  // 9. Retention respects null (unlimited) vs explicit project_settings.retention_days
  await cleanupExpiredData();
  assert.equal(db.deletedRows.length, 0);
  db.projectSettings.set(PROJ_1, { retention_days: 14 });
  await cleanupExpiredData();
  assert.ok(db.deletedRows.length > 0);
  assert.ok(!db.queriedTables.includes('plans'));
  assert.ok(!db.queriedTables.includes('payments'));
});
