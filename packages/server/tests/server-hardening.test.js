import { hitRpc, listRpc, projectRpc, eventRpc } from './quota-fixtures.js';
import './provider-fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';

process.env.NODE_ENV = 'test';
process.env.CLOUD_MODE = 'true';
process.env.JWT_SECRET = 'test-only-secret';
process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_KEY = 'test-only-service-key';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.FRONTEND_URLS = 'http://localhost:5173';
Object.assign(process.env, {
  BILLING_ENABLED: 'true', BILLING_HOLD: 'true', RAZORPAY_KEY_ID: 'rzp_test_hold', RAZORPAY_KEY_SECRET: 'dummy',
});

const { default: supabase } = await import('../src/config/supabase.js');
const { default: createApp } = await import('../src/app.js');
const { generateToken, verifyToken } = await import('../src/utils/jwt.js');
const { getClientIp } = await import('../src/utils/ip.js');
const { default: setupVisitorSocket } = await import('../src/socket/visitorSocket.js');
const { deliverWebhookWithRetry } = await import('../src/services/webhook.service.js');
const { __resetPlanRateLimiters } = await import('../src/middlewares/rateLimiter.js');

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = '22222222-2222-4222-8222-222222222222';
const OUTSIDER_ID = '33333333-3333-4333-8333-333333333333';
const PROJECT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const VISITOR_ID = 'vvvvvvvv-vvvv-4vvv-8vvv-vvvvvvvvvvvv';

function createMemoryDb({ plan = 'pro', verifiedOrigin = null } = {}) {
  const nowIso = new Date().toISOString();
  const currentMonth = nowIso.slice(0, 7);

  const tables = {
    users: [
      { id: OWNER_ID, email: 'owner@example.com', name: 'Owner', plan, is_verified: true, linked_accounts: {}, created_at: nowIso },
      { id: MEMBER_ID, email: 'member@example.com', name: 'Member', plan: 'pro', is_verified: true, linked_accounts: {}, created_at: nowIso },
      { id: OUTSIDER_ID, email: 'outsider@example.com', name: 'Outsider', plan: 'nano', is_verified: true, linked_accounts: {}, created_at: nowIso },
    ],
    user_sessions: [],
    projects: [
      {
        id: PROJECT_ID,
        user_id: OWNER_ID,
        owner_id: OWNER_ID,
        name: 'hardening-site',
        tracking_id: 'trk_safe123',
        plan,
        is_active: true,
        is_pinned: false,
        allowed_origins: verifiedOrigin || null,
        timezone: 'UTC',
        created_at: nowIso,
      },
    ],
    project_origins: verifiedOrigin
      ? [
          {
            id: 'orig-1',
            project_id: PROJECT_ID,
            origin: verifiedOrigin,
            hostname: new URL(verifiedOrigin).hostname,
            status: 'verified',
            verification_token: 'tok-verified',
          },
        ]
      : [],
    project_members: [
      { id: 'mem-owner', project_id: PROJECT_ID, user_id: OWNER_ID, role: 'owner', status: 'active' },
      { id: 'mem-active', project_id: PROJECT_ID, user_id: MEMBER_ID, role: 'viewer', status: 'active' },
    ],
    project_settings: [
      { project_id: PROJECT_ID, anonymize_ip: true, retention_days: 90, tracking_enabled: true },
    ],
    api_keys: [],
    usages: [
      { id: 'usg-1', user_id: OWNER_ID, project_id: PROJECT_ID, month: currentMonth, views: 0, count: 0 },
    ],
    ingested_events: [],
    visitors: [
      {
        id: VISITOR_ID,
        project_id: PROJECT_ID,
        visitor_hash: 'vh-1',
        session_id: 'sess-utm-1',
        referrer: 'https://newsletter.example.org/issue-1',
        country: 'US',
        country_name: 'United States',
        country_code: 'US',
        region: 'California',
        city: 'San Francisco',
        device_type: 'desktop',
        browser: 'Chrome',
        operating_system: 'Windows',
        os: 'Windows',
        created_at: nowIso,
        last_seen: nowIso,
        last_seen_at: nowIso,
      },
    ],
    sessions: [
      {
        id: 'sess-row-1',
        project_id: PROJECT_ID,
        session_id: 'sess-utm-1',
        visitor_id: VISITOR_ID,
        referrer: 'https://newsletter.example.org/issue-1',
        utm_source: 'newsletter',
        utm_medium: 'email',
        utm_campaign: 'launch',
        page_views: 2,
        event_count: 1,
        duration_seconds: 120,
        started_at: nowIso,
      },
    ],
    page_views: [
      {
        id: 'pv-1',
        project_id: PROJECT_ID,
        visitor_id: VISITOR_ID,
        session_id: 'sess-utm-1',
        path: '/pricing',
        page_url: 'https://allowed.example.com/pricing',
        title: 'Pricing',
        referrer: 'https://newsletter.example.org/issue-1',
        viewed_at: nowIso,
        created_at: nowIso,
      },
    ],
    events: [],
    counters: [{ project_id: PROJECT_ID, count: 1 }],
    analytics_daily: [],
    activity_logs: [],
    notifications: [],
    shared_reports: [],
    webhook_deliveries: [],
    webhooks: [],
  };

  const visitorSelects = [];
  const clone = (row) => (row === null || row === undefined ? row : JSON.parse(JSON.stringify(row)));

  function makeQuery(tableName) {
    let filters = [];
    let isInsert = false;
    let isUpdate = false;
    let isUpsert = false;
    let payload = null;
    let upsertConflict = null;
    let limitN = null;
    let orderCol = null;
    let orderAsc = true;
    let countOnly = false;
    let singleMode = null;

    const matchRow = (row) =>
      filters.every((f) => {
        if (f.type === 'eq') return row[f.col] === f.val;
        if (f.type === 'neq') return row[f.col] !== f.val;
        if (f.type === 'in') return Array.isArray(f.val) && f.val.includes(row[f.col]);
        if (f.type === 'not') {
          if (f.op === 'is' && f.val === null) return row[f.col] !== null && row[f.col] !== undefined;
          return true;
        }
        if (f.type === 'gte') return String(row[f.col] ?? '') >= String(f.val);
        if (f.type === 'lte') return String(row[f.col] ?? '') <= String(f.val);
        if (f.type === 'lt') return String(row[f.col] ?? '') < String(f.val);
        if (f.type === 'ilike') {
          const needle = String(f.val).replace(/%/g, '').toLowerCase();
          return String(row[f.col] ?? '').toLowerCase().includes(needle);
        }
        if (f.type === 'or') {
          return f.expr.split(',').some((clause) => {
            const [col, op, ...rest] = clause.split('.');
            const val = rest.join('.');
            if (op === 'eq') return String(row[col]) === val;
            return false;
          });
        }
        return true;
      });

    const exec = async () => {
      const table = tables[tableName] || (tables[tableName] = []);

      if (isInsert) {
        const rows = Array.isArray(payload) ? payload : [payload];
        const inserted = rows.map((r) => {
          const rec = {
            id: r.id || crypto.randomUUID(),
            created_at: r.created_at || new Date().toISOString(),
            ...clone(r),
          };
          table.push(rec);
          return clone(rec);
        });
        return singleMode ? { data: inserted[0] || null, error: null } : { data: inserted, error: null };
      }

      if (isUpsert) {
        const rows = Array.isArray(payload) ? payload : [payload];
        const out = [];
        for (const r of rows) {
          const idx = upsertConflict
            ? table.findIndex((existing) => existing[upsertConflict] === r[upsertConflict])
            : -1;
          if (idx >= 0) {
            table[idx] = { ...table[idx], ...clone(r) };
            out.push(clone(table[idx]));
          } else {
            const rec = {
              id: r.id || crypto.randomUUID(),
              created_at: r.created_at || new Date().toISOString(),
              ...clone(r),
            };
            table.push(rec);
            out.push(clone(rec));
          }
        }
        return singleMode ? { data: out[0] || null, error: null } : { data: out, error: null };
      }

      if (isUpdate) {
        const matched = [];
        for (let i = 0; i < table.length; i++) {
          if (matchRow(table[i])) {
            table[i] = { ...table[i], ...clone(payload) };
            matched.push(clone(table[i]));
          }
        }
        return singleMode ? { data: matched[0] || null, error: null } : { data: matched, error: null };
      }

      let matched = table.filter(matchRow).map(clone);
      if (orderCol) {
        matched.sort((a, b) => {
          const av = String(a[orderCol] ?? '');
          const bv = String(b[orderCol] ?? '');
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (limitN !== null) matched = matched.slice(0, limitN);
      if (countOnly) return { count: matched.length, data: null, error: null };
      if (singleMode === 'single') {
        if (!matched[0]) return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
        return { data: matched[0], error: null };
      }
      if (singleMode === 'maybeSingle') {
        return { data: matched[0] || null, error: null };
      }
      return { data: matched, count: matched.length, error: null };
    };

    const builder = {
      select(cols, opts) {
        if (tableName === 'visitors' && typeof cols === 'string') {
          visitorSelects.push(cols);
        }
        if (opts?.head && opts?.count) countOnly = true;
        return builder;
      },
      insert(data) {
        isInsert = true;
        payload = data;
        return builder;
      },
      update(data) {
        isUpdate = true;
        payload = data;
        return builder;
      },
      upsert(data, opts) {
        isUpsert = true;
        payload = data;
        upsertConflict = opts?.onConflict || null;
        return builder;
      },
      eq(col, val) {
        filters.push({ type: 'eq', col, val });
        return builder;
      },
      neq(col, val) {
        filters.push({ type: 'neq', col, val });
        return builder;
      },
      in(col, val) {
        filters.push({ type: 'in', col, val });
        return builder;
      },
      not(col, op, val) {
        filters.push({ type: 'not', col, op, val });
        return builder;
      },
      gte(col, val) {
        filters.push({ type: 'gte', col, val });
        return builder;
      },
      lte(col, val) {
        filters.push({ type: 'lte', col, val });
        return builder;
      },
      lt(col, val) {
        filters.push({ type: 'lt', col, val });
        return builder;
      },
      ilike(col, val) {
        filters.push({ type: 'ilike', col, val });
        return builder;
      },
      or(expr) {
        filters.push({ type: 'or', expr });
        return builder;
      },
      order(col, opts) {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit(n) {
        limitN = n;
        return builder;
      },
      single() {
        singleMode = 'single';
        return builder;
      },
      maybeSingle() {
        singleMode = 'maybeSingle';
        return builder;
      },
      then(resolve, reject) {
        return exec().then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    tables,
    visitorSelects,
    from: (tableName) => makeQuery(tableName),
    rpc: async (fnName, params) => {
      if (fnName === 'list_accessible_projects') return listRpc(tables, params);
      if (fnName === 'create_project_with_quota') return projectRpc(tables, params);
    if (fnName === 'record_analytics_hit') return hitRpc(tables, params);
      if (fnName === 'consume_monthly_event_quota_v2') return eventRpc(tables, params);
      if (fnName === 'increment_project_counter') {
        const c = tables.counters.find((r) => r.project_id === params.p_id);
        if (c) c.count += 1;
        else tables.counters.push({ project_id: params.p_id, count: 1 });
        return { data: null, error: null };
      }
      if (fnName === 'check_shared_report_quota') {
        const used = tables.shared_reports.filter((r) => r.user_id === params.p_user_id).length;
        return { data: { allowed: used < params.p_limit, used }, error: null };
      }
      return { data: null, error: { message: 'RPC not mocked' } };
    },
  };
}

async function startServer(t, db) {
  const origFrom = supabase.from;
  const origRpc = supabase.rpc;
  supabase.from = db.from;
  supabase.rpc = db.rpc;
  __resetPlanRateLimiters();

  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => {
    server.closeAllConnections?.();
    server.close();
    supabase.from = origFrom;
    supabase.rpc = origRpc;
    delete process.env.STRICT_ORIGIN_VERIFICATION;
    delete process.env.REQUIRE_API_KEY_FOR_ANALYTICS;
  });
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

function makeAuthHeaders(db, userId = OWNER_ID) {
  const token = generateToken(userId);
  const decoded = verifyToken(token);
  db.tables.user_sessions.push({
    id: `us-${decoded.jti}`,
    user_id: userId,
    token_id: decoded.jti,
    token_jti: decoded.jti,
    purpose: 'session',
    revoked_at: null,
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
  });
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
}

test('Tracker script rejects XSS trackingId payloads, rejects untrusted hosts, and renders safe bundled SDK', async (t) => {
  const db = createMemoryDb();
  const baseUrl = await startServer(t, db);

  // Invalid trackingId payloads (XSS / breakout attempts) must return 400
  for (const badId of ['%22;alert(1);%22', '%3Cscript%3E', 'not_a_valid_id']) {
    const res = await fetch(`${baseUrl}/api/v1/track/${badId}/script.js`);
    assert.equal(res.status, 400, `trackingId ${badId} must be rejected with 400`);
  }

  // Untrusted host headers must be rejected cleanly with 400
  const badHostRes = await fetch(`${baseUrl}/api/v1/track/script.js`, {
    headers: { 'x-forwarded-host': 'evil.attacker.com' },
  });
  assert.equal(badHostRes.status, 400);
  const badHostBody = await badHostRes.json();
  assert.equal(badHostBody.code, 'INVALID_HOST');

  // Valid trk_ ID renders @webpulse/tracker bundle cleanly with local test apiBaseUrl
  const okRes = await fetch(`${baseUrl}/api/v1/track/trk_safe123/script.js`);
  assert.equal(okRes.status, 200);
  assert.match(okRes.headers.get('content-type') || '', /application\/javascript/);
  const code = await okRes.text();
  assert.ok(code.includes('"trk_safe123"'));
  assert.ok(code.includes(`${baseUrl}/api/v1`));

  const sent = [];
  vm.runInContext(
    code,
    vm.createContext({
      window: {
        location: { href: 'https://allowed.example.com/' },
        crypto: { randomUUID: () => '44444444-4444-4444-8444-444444444444' },
      },
      document: { referrer: '', title: 'Home', currentScript: null },
      navigator: { userAgent: 'Mozilla/5.0 TestBrowser', sendBeacon: () => true },
      Blob,
      console,
      fetch: async (url, opts) => {
        sent.push({ url, opts });
        return { ok: true, status: 200 };
      },
    })
  );
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, `${baseUrl}/api/v1/track/events`);
});

test('Tracking endpoints reject PostgREST filter injection keys before querying Supabase', async (t) => {
  const db = createMemoryDb();
  const baseUrl = await startServer(t, db);

  const eventInject = await fetch(`${baseUrl}/api/v1/track/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'en-US',
      'x-api-key': 'trk_safe123,id.eq.1',
    },
    body: JSON.stringify({ event: 'page_view', url: 'https://allowed.example.com/' }),
  });
  assert.equal(eventInject.status, 400);

  const countInject = await fetch(`${baseUrl}/api/v1/analytics/count`, {
    headers: { 'x-api-key': 'trk_safe123,or(id.eq.1)' },
  });
  assert.equal(countInject.status, 400);

  const legacyInject = await fetch(`${baseUrl}/api/track/trk_safe123.eq.1,id.neq.0`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'en-US',
    },
    body: JSON.stringify({ pageUrl: 'https://allowed.example.com/' }),
  });
  assert.equal(legacyInject.status, 400);
});

test('sendBeacon text/plain JSON ingestion works and strict/unapproved origins return 403', async (t) => {
  const dbZero = createMemoryDb();
  const baseZero = await startServer(t, dbZero);

  // Strict 0-origin mode blocks public trk_ ingestion with 403
  process.env.STRICT_ORIGIN_VERIFICATION = 'true';
  const strictZero = await fetch(`${baseZero}/api/v1/track/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=UTF-8',
      'Accept-Language': 'en-US',
      Origin: 'https://any.example.com',
    },
    body: JSON.stringify({
      tracking_id: 'trk_safe123',
      event: 'page_view',
      url: 'https://any.example.com/',
      event_id: 'evt-strict-0',
    }),
  });
  assert.equal(strictZero.status, 403);

  // Verified origin: approved text/plain sendBeacon passes (200), unapproved returns 403
  const dbVerified = createMemoryDb({ verifiedOrigin: 'https://allowed.example.com' });
  const baseVerified = await startServer(t, dbVerified);

  const preflight = origin => fetch(baseVerified + '/api/v1/track/trk_safe123', {
    method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
  });
  const allowed = await preflight('https://allowed.example.com');
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://allowed.example.com');
  assert.equal(allowed.headers.get('access-control-allow-credentials'), null);
  const denied = await preflight('https://other.example.com');
  assert.equal(denied.headers.get('access-control-allow-origin'), null);

  const okBeacon = await fetch(`${baseVerified}/api/v1/track/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=UTF-8',
      'Accept-Language': 'en-US',
      Origin: 'https://allowed.example.com',
    },
    body: JSON.stringify({
      tracking_id: 'trk_safe123',
      event: 'page_view',
      url: 'https://allowed.example.com/blog',
      event_id: 'evt-beacon-ok',
    }),
  });
  assert.equal(okBeacon.status, 200);

  const blockedBeacon = await fetch(`${baseVerified}/api/v1/track/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=UTF-8',
      'Accept-Language': 'en-US',
      Origin: 'https://evil.example.com',
    },
    body: JSON.stringify({
      tracking_id: 'trk_safe123',
      event: 'page_view',
      url: 'https://evil.example.com/',
      event_id: 'evt-beacon-bad',
    }),
  });
  assert.equal(blockedBeacon.status, 403);
});

test('Socket.IO join_project permits owner and active project_members while rejecting outsiders', async (t) => {
  const db = createMemoryDb();
  const origFrom = supabase.from;
  supabase.from = db.from;
  t.after(() => {
    supabase.from = origFrom;
  });

  let connectionHandler = null;
  const mockIo = {
    use: () => {},
    on: (evt, fn) => {
      if (evt === 'connection') connectionHandler = fn;
    },
  };
  setupVisitorSocket(mockIo);

  async function attemptJoin(userId) {
    const joined = [];
    const handlers = {};
    connectionHandler({
      user: { id: userId },
      join: (room) => joined.push(room),
      leave: () => {},
      on: (evt, fn) => {
        handlers[evt] = fn;
      },
      emit: () => {},
      disconnect: () => {},
    });
    let ack = null;
    await handlers.join_project(PROJECT_ID, (res) => {
      ack = res;
    });
    return { joined, ack };
  }

  const ownerRes = await attemptJoin(OWNER_ID);
  assert.deepEqual(ownerRes.ack, { success: true });
  assert.ok(ownerRes.joined.includes(`project_${PROJECT_ID}`));

  const memberRes = await attemptJoin(MEMBER_ID);
  assert.deepEqual(memberRes.ack, { success: true });
  assert.ok(memberRes.joined.includes(`project_${PROJECT_ID}:member:mem-active`));
  assert.ok(!memberRes.joined.includes(`project_${PROJECT_ID}`));

  const outsiderRes = await attemptJoin(OUTSIDER_ID);
  assert.equal(outsiderRes.ack?.error, 'UNAUTHORIZED');
  assert.ok(!outsiderRes.joined.includes(`project_${PROJECT_ID}`));
});

test('dashboard snapshot is scoped to the signed-in account and excludes raw visitor details', async (t) => {
  const db = createMemoryDb({ plan: 'pro' });
  const url = await startServer(t, db) + '/api/v1/analytics/dashboard-ranges';
  for (const query of ['offset=841', 'offset=-721', 'offset=1.5', 'offset=1&offset=2']) {
    assert.equal((await fetch(url + '?' + query, { headers: makeAuthHeaders(db, OWNER_ID) })).status, 400);
  }
  db.tables.page_views[0].user_id = OWNER_ID;
  db.tables.visitors[0].user_id = OWNER_ID;
  db.tables.events.push({ id: 'one', project_id: PROJECT_ID, occurred_at: new Date().toISOString() });
  assert.equal((await fetch(url)).status, 401);
  const res = await fetch(url, { headers: makeAuthHeaders(db, OWNER_ID) });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /no-store/);
  const data = await res.json();
  assert.equal(data.user, undefined);
  db.tables.usages[0].views = 17;
  db.tables.usages.push({ ...db.tables.usages[0], project_id: 'foreign', views: 900 });
  const first = await fetch(url + '?initial=1', { headers: makeAuthHeaders(db, OWNER_ID) });
  assert.match(first.headers.get('server-timing'), /ip;dur=.*session;dur=.*plan;dur=.*views;dur=/);
  assert.match(first.headers.get('cache-control'), /no-store/);
  const initial = await first.json();
  assert.equal(initial.user.id, OWNER_ID);
  assert.equal(initial.usage.totalViews, 17);
  const standalone = await fetch(url.replace('analytics/dashboard-ranges', 'usage'), { headers: makeAuthHeaders(db, OWNER_ID) });
  assert.deepEqual(initial.usage, await standalone.json());
  assert.equal(initial.usage.monthlyLimit, initial.user.entitlements.limits.monthly_events);
  assert.equal(data.usage, undefined);
  assert.equal(initial.audit, undefined);
  assert.equal(initial.alpha, undefined);
  assert.equal(initial.ranges['24h'].eventsCount, 2);
  assert.doesNotMatch(JSON.stringify(initial.user), /password_hash|otp_code|reset_token/);
  assert.equal(data.ranges['24h'].eventsCount, 2);
  assert.equal(data.ranges['24h'].organizationEvents, undefined);
  assert.doesNotMatch(JSON.stringify(data.ranges), /ip_address|visitor_id|session_id|visitor_hash/);
  const other = await fetch(url, { headers: makeAuthHeaders(db, OUTSIDER_ID) });
  assert.equal((await other.json()).ranges['30d'].eventsCount, 0);
});

test('legacy share URLs only allow an authenticated owner preview', async (t) => {
  const db = createMemoryDb({ plan: 'pro' });
  const project = db.tables.projects.find(p => p.id === PROJECT_ID);
  project.share_token = globalThis.crypto.randomUUID();
  project.archived_at = null;
  project.is_public_shared = false;
  const base = await startServer(t, db) + '/api/v1/projects';
  const preview = base + '/share-preview/' + project.share_token;
  assert.equal((await fetch(base + '/share/' + project.share_token)).status, 404);
  assert.equal((await fetch(preview)).status, 401);
  assert.equal((await fetch(preview, { headers: makeAuthHeaders(db, MEMBER_ID) })).status, 404);
  const headers = makeAuthHeaders(db, OWNER_ID);
  const result = await fetch(preview, { headers });
  assert.equal(result.status, 200);
  assert.match(result.headers.get('cache-control'), /no-store/);
  const body = await result.json();
  assert.equal(body.report.ownerPreview, true);
  assert.equal(body.stats.trafficData.length, 7);
  assert.deepEqual(body.project, { name: project.name });
  assert.equal(db.tables.shared_reports.length, 0);
  project.share_token = null;
  assert.equal((await fetch(preview, { headers })).status, 404);
});

test('Project pin toggle, share token regeneration, and createProject origin checks work cleanly', async (t) => {
  const db = createMemoryDb({ plan: 'pro' });
  const baseUrl = await startServer(t, db);
  const headers = makeAuthHeaders(db, OWNER_ID);

  // togglePin flips false -> true -> false
  const pin1 = await fetch(`${baseUrl}/api/v1/projects/${PROJECT_ID}/pin`, { method: 'PUT', headers });
  assert.equal(pin1.status, 200);
  assert.equal((await pin1.json()).is_pinned, true);

  const pin2 = await fetch(`${baseUrl}/api/v1/projects/${PROJECT_ID}/pin`, { method: 'PUT', headers });
  assert.equal(pin2.status, 200);
  assert.equal((await pin2.json()).is_pinned, false);

  // regenerateShareToken invokes shareService cleanly and returns share_token
  const regen = await fetch(`${baseUrl}/api/v1/projects/${PROJECT_ID}/regenerate-token`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ title: 'Weekly Report', range: '7d' }),
  });
  assert.equal(regen.status, 200);
  const regenBody = await regen.json();
  assert.ok(regenBody.share_token && regenBody.share_token.length > 10);
  assert.ok(regenBody.report);

  // createProject uses correct allowedOriginsLimit + rawOrigin
  const created = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'new-client-app',
      allowedOrigins: 'https://client.example.com',
    }),
  });
  assert.equal(created.status, 201);
  assert.equal(db.tables.project_origins.some((o) => o.origin === 'https://client.example.com'), true);
});

test('Linked accounts Telegram enforces canonical plan rank (nano/lite=403, pro/max=200)', async (t) => {
  for (const [plan, expectedStatus] of [
    ['nano', 403],
    ['lite', 403],
    ['pro', 200],
    ['max', 200],
  ]) {
    const db = createMemoryDb({ plan });
    const baseUrl = await startServer(t, db);
    const headers = makeAuthHeaders(db, OWNER_ID);

    const res = await fetch(`${baseUrl}/api/v1/user/linked-accounts/telegram`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ chat_id: '123456', username: 'alice', bot_token: '123456:' + 'a'.repeat(35) }),
    });
    assert.equal(res.status, expectedStatus, `plan ${plan} expected ${expectedStatus}`);
    if (expectedStatus === 200) {
      const body = await res.json();
      assert.equal(body.linked_accounts?.telegram?.bot_token, undefined);
      assert.equal(body.linked_accounts?.telegram?.username, 'alice');
    }
  }
});

test('Cloud billing hold blocks mutations and provider calls with test credentials but permits local history', async t => {
  const db = createMemoryDb({ plan: 'pro' });
  db.tables.payments = [{ user_id: OWNER_ID, plan_id: 'pro', provider_payment_id: 'pay_history', status: 'paid' }];
  const base = await startServer(t, db);
  const headers = makeAuthHeaders(db, OWNER_ID);
  assert.equal((await import('../src/config/razorpay.js')).default, null);
  const https = (await import('node:https')).default;
  const request = t.mock.method(https, 'request', () => { throw new Error('Unexpected provider call'); });
  db.tables.users.find(u => u.id === OWNER_ID).role = 'admin';
  const denied = await fetch(base + '/api/v1/admin/coupons', { method:'POST', headers, body:'{}' });
  assert.equal(denied.status, 503);
  assert.equal((await denied.json()).code, 'BILLING_DISABLED');
  for (const path of ['order', 'verify', 'offers/test/claim', 'downgrade', 'receipt/pay_123', 'receipt/pay_123/email']) {
    const res = await fetch(base + '/api/v1/payment/' + path, path === 'receipt/pay_123' ? { headers } :
      { method: 'POST', headers, body: JSON.stringify({ planId: path === 'downgrade' ? 'nano' : 'lite', couponCode: 'TEST' }) });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).code, 'BILLING_DISABLED');
  }
  assert.equal(db.tables.users.find(u => u.id === OWNER_ID).plan, 'pro');
  const history = await fetch(base + '/api/v1/payment/history', { headers });
  assert.equal(history.status, 200);
  assert.equal((await history.json())[0].id, 'pay_history');
  assert.equal(request.mock.callCount(), 0);
});

test('Webhook delivery blocks DNS-rebinding private/loopback/metadata IPs before fetching', async (t) => {
  const db = createMemoryDb();
  const origFrom = supabase.from;
  supabase.from = db.from;
  t.after(() => {
    supabase.from = origFrom;
  });

  for (const blockedIp of ['127.0.0.1', '169.254.169.254', '10.0.0.5', '::1']) {
    let fetcherCalled = false;
    const res = await deliverWebhookWithRetry({
      webhook: { id: 'wh-1', project_id: PROJECT_ID, url: 'https://rebind.example.com/hook', secret_hash: 'h' },
      eventType: 'event.tracked',
      payload: { ok: true },
      rawSecret: 'whsec_test',
      dnsLookup: async () => [{ address: blockedIp, family: blockedIp.includes(':') ? 6 : 4 }],
      fetcher: async () => {
        fetcherCalled = true;
        return { ok: true, status: 200 };
      },
      baseDelayMs: 1,
    });
    assert.equal(res.delivered, false);
    assert.equal(res.blocked, true);
    assert.equal(res.code, 'SSRF_BLOCKED');
    assert.equal(fetcherCalled, false, `fetcher must not run for DNS-resolved ${blockedIp}`);
  }

  let capturedOpts = null;
  const ok = await deliverWebhookWithRetry({
    webhook: { id: 'wh-2', project_id: PROJECT_ID, url: 'https://hooks.example.com/ok', secret_hash: 'h' },
    eventType: 'event.tracked',
    payload: { ok: true },
    rawSecret: 'whsec_test',
    dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
    fetcher: async (_url, opts) => {
      capturedOpts = opts;
      return { ok: true, status: 200 };
    },
    baseDelayMs: 1,
  });
  assert.equal(ok.delivered, true);
  assert.equal(capturedOpts?.redirect, 'manual');
});

test('getClientIp prefers req.ip over spoofed x-forwarded-for and analytics UTM queries enrich from sessions', async (t) => {
  assert.equal(
    getClientIp({ ip: '198.51.100.10', headers: { 'x-forwarded-for': '203.0.113.99' } }),
    '198.51.100.10'
  );

  const db = createMemoryDb({ plan: 'pro' });
  const baseUrl = await startServer(t, db);
  const headers = makeAuthHeaders(db, OWNER_ID);

  const res = await fetch(
    `${baseUrl}/api/v1/projects/${PROJECT_ID}/analytics/overview?utm_source=newsletter`,
    { headers }
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.totalPageViews, 1);
  assert.equal(body.uniqueVisitors, 1);
  assert.ok(db.visitorSelects.length > 0);
  for (const cols of db.visitorSelects) {
    assert.equal(/\butm_source\b|\butm_medium\b|\butm_campaign\b/.test(cols), false);
  }

  const resMiss = await fetch(
    `${baseUrl}/api/v1/projects/${PROJECT_ID}/analytics/overview?utm_source=nonexistent`,
    { headers }
  );
  assert.equal(resMiss.status, 200);
  assert.equal((await resMiss.json()).totalPageViews, 0);
});

test('cookie sessions require the CSRF header and never replace a rejected bearer credential', async (t) => {
  const db = createMemoryDb({ plan: 'pro' });
  const base = await startServer(t, db);
  const credentials = makeAuthHeaders(db);
  const cookie = 'token=' + credentials.Authorization.slice(7);
  const url = base + '/api/v1/user/linked-accounts';
  assert.equal((await fetch(url, { headers: { cookie } })).status, 200);
  assert.equal((await fetch(url, { headers: { cookie, Authorization: 'Bearer invalid' } })).status, 401);
  const post = headers => fetch(url + '/telegram', {
    method: 'POST', headers: { cookie, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ chat_id: '123456', bot_token: 'invalid' }),
  });
  assert.equal((await post({})).status, 403);
  assert.equal((await post({ Authorization: 'Bearer invalid' })).status, 401);
  assert.equal((await post({ 'X-Requested-With': 'XMLHttpRequest' })).status, 400);
  assert.equal(db.tables.users.find(user => user.id === OWNER_ID).linked_accounts?.telegram, undefined);
});

test('Profile and session responses never serialize private columns or accept custom limit writes', async t => {
  const db = createMemoryDb({ plan: 'nano' });
  const user = db.tables.users.find(u => u.id === OWNER_ID);
  const hidden = ['otp_code', 'otp_expires_at', 'password_hash', 'reset_token', 'reset_token_expires_at',
    'telegram_bot_token', 'linked_accounts', 'role', 'alpha_flags', 'custom_limits', 'razorpay_customer_id'];
  Object.assign(user, Object.fromEntries(hidden.map(key => [key, 'private-value'])), {
    custom_limits: { projects: 8, team_members: 6, monthly_events: 75, origins_per_project: 7, retention_days: 45,
      features: { globe_analyze: true, team_collaboration: true }, access: { v2_beta: true }, internal: 'private-value' },
  });
  const base = await startServer(t, db);
  const headers = makeAuthHeaders(db, OWNER_ID);
  const profile = await fetch(base + '/api/v1/user/profile', {
    method: 'PUT', headers, body: JSON.stringify({ name: 'New name', custom_limits: { projects: 900 }, role: 'admin' }),
  });
  assert.equal(profile.status, 200);
  const updated = (await profile.json()).user;
  assert.equal(updated.name, 'New name');
  const session = (await (await fetch(base + '/api/v1/auth/session', { headers })).json()).user;
  for (const body of [updated, session]) {
    for (const key of hidden) assert.equal(Object.hasOwn(body, key), false, key);
    assert.doesNotMatch(JSON.stringify(body), /private-value/);
  }
  assert.equal(session.entitlements.limits.projects, 8);
  assert.equal(session.entitlements.features.globe_analyze, true);
  assert.equal(session.entitlements.access.v2_beta, true);
  const usage = await (await fetch(base + '/api/v1/usage', { headers })).json();
  assert.deepEqual([usage.projectLimit, usage.teamMembersLimit, usage.monthlyLimit, usage.allowedOriginsLimit, usage.retentionDays],
    [8, 6, 75, 7, 45]);
  const members = await (await fetch(base + '/api/v1/projects/' + PROJECT_ID + '/members', { headers })).json();
  assert.equal(members.limit, 6);
});

test('Project creation and event accounting fail closed on RPC failures', async t => {
  const db = createMemoryDb();
  db.rpc = async () => ({ error: { code: 'PGRST202' } });
  const base = await startServer(t, db);
  const headers = makeAuthHeaders(db, OWNER_ID);
  const before = db.tables.projects.length;
  const res = await fetch(base + '/api/v1/projects', { headers, method: 'POST', body: JSON.stringify({ name: 'no_fallback' }) });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, 'PROJECT_CREATION_UNAVAILABLE');
  assert.equal(db.tables.projects.length, before);
  const { consumeEventQuota } = await import('../src/services/usage.service.js');
  await assert.rejects(consumeEventQuota(OWNER_ID, PROJECT_ID, 'retry'), { code: 'QUOTA_UNAVAILABLE' });
  assert.equal(db.tables.usages[0].views, 0);
});

test('shared discovery respects ownership, revocation and failed reads', async (t) => {
  const db = createMemoryDb({ plan: 'pro' });
  const base = await startServer(t, db) + '/api/v1/projects';
  const headers = makeAuthHeaders(db, MEMBER_ID);
  const project = db.tables.projects.find((p) => p.id === PROJECT_ID);
  project.share_token = 'private';
  const own = '66666666-6666-4666-8666-666666666666';
  db.tables.projects.push({ name: project.name, id: own, user_id: MEMBER_ID });
  const list = async () => (await fetch(base, { headers })).json();
  const accessible = await list();
  assert.deepEqual(accessible.filter((p) => p.isOwner).map((p) => p.id), [own]);
  assert.equal(accessible.find((p) => p.id === PROJECT_ID).memberRole, 'viewer');
  const url = base + '/' + PROJECT_ID;
  const detail = await (await fetch(url, { headers })).json();
  assert.equal(detail.isOwner, false);
  assert.equal(detail.id, PROJECT_ID);
  assert.equal(detail.share_token, undefined);
  assert.equal(detail.user_id, undefined);
  const byName = base + '/' + project.name;
  assert.equal((await (await fetch(byName, { headers })).json()).id, own);
  const before = structuredClone(db.tables.visitors);
  assert.equal((await fetch(url, { method: 'DELETE', headers })).status, 403);
  assert.deepEqual(db.tables.visitors, before);
  const twin = '77777777-7777-4777-8777-777777777777';
  db.tables.projects.push({ name: 'Other', id: twin, user_id: OUTSIDER_ID });
  db.tables.project_members.push({ project_id: twin, user_id: MEMBER_ID, role: 'admin', status: 'active' });
  project.name = 'Other';
  assert.equal((await fetch(base + '/Other', { headers })).status, 409);
  db.tables.project_members.find(m => m.project_id === twin).status = null;
  assert.equal((await (await fetch(base + '/Other', { headers })).json()).id, PROJECT_ID);
  db.tables.project_members.find((m) => m.user_id === MEMBER_ID).status = 'revoked';
  assert.equal((await fetch(base.replace('/projects', '/activity/') + PROJECT_ID, { headers })).status, 404);
  assert.equal((await fetch(url, { headers })).status, 404);
  assert.deepEqual((await list()).map((p) => p.id), [own]);
  supabase.rpc = async () => ({ error: { message: 'unavailable' } });
  assert.equal((await fetch(base, { headers })).status, 503);
});

test('delayed socket joins cannot receive activity after removal or override a leave', async t => {
  const { emitProjectActivity } = await import('../src/socket/projectRooms.js');
  const db = createMemoryDb();
  t.mock.method(supabase, 'from', db.from);
  let connect;
  const handlers = {};
  const rooms = new Set();
  const messages = [];
  const io = {
    use() {},
    on(event, fn) { if (event === 'connection') connect = fn; },
    to(targets) {
      return { emit(_, data) { if (targets.some(room => rooms.has(room))) messages.push(data); } };
    },
  };
  setupVisitorSocket(io);
  let resume;
  let started;
  const joining = new Promise(resolve => { started = resolve; });
  connect({
    user: { id: MEMBER_ID },
    join(room) {
      rooms.add(room);
      if (room.startsWith('project_')) {
        started();
        return new Promise(resolve => { resume = resolve; });
      }
    },
    leave(room) { rooms.delete(room); },
    on(event, fn) { handlers[event] = fn; },
  });
  const results = [];
  const attempt = handlers.join_project(PROJECT_ID, r => results.push(r));
  await joining;
  await emitProjectActivity(io, PROJECT_ID, 'allowed');
  const membership = db.tables.project_members.find(m => m.id === 'mem-active');
  membership.status = 'inactive';
  await emitProjectActivity(io, PROJECT_ID, 'removed');
  membership.id = 'replacement';
  membership.status = 'active';
  await emitProjectActivity(io, PROJECT_ID, 'reinvited');
  resume();
  await attempt;
  assert.deepEqual(messages, ['allowed']);
  assert.equal(results[0].error, 'UNAUTHORIZED');
  const second = handlers.join_project(PROJECT_ID, r => results.push(r));
  handlers.leave_project(PROJECT_ID);
  await second;
  assert.equal(results[1].error, 'CANCELLED');
  assert.deepEqual([...rooms], [`user_${MEMBER_ID}`]);
  handlers.disconnect();
});
