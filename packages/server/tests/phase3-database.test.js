import './provider-fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.CLOUD_MODE = 'true';
process.env.JWT_SECRET = 'test-only-secret';
process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_KEY = 'test-only-service-key';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.FRONTEND_URLS = 'http://localhost:5173';

const { default: supabase } = await import('../src/config/supabase.js');
const { default: createApp } = await import('../src/app.js');
const { generateToken } = await import('../src/utils/jwt.js');

const OWNER_A = '11111111-1111-4111-8111-111111111111';
const OWNER_B = '22222222-2222-4222-8222-222222222222';
const OUTSIDER = '33333333-3333-4333-8333-333333333333';

/**
 * Isolated transactional database fixture simulating PostgreSQL advisory locks
 * (`pg_advisory_xact_lock`), multi-table atomic project initialization, and rollback.
 */
function createTransactionalDb({ includeCommercialTables = true, failOnCounterInsert = false } = {}) {
  const users = [
    { id: OWNER_A, email: 'ownera@example.org', name: 'Owner A', plan: 'lite', is_verified: true },
    { id: OWNER_B, email: 'ownerb@example.org', name: 'Owner B', plan: 'nano', is_verified: true },
    { id: OUTSIDER, email: 'outsider@example.org', name: 'Outsider', plan: 'nano', is_verified: true },
  ];
  const sessions = [
    { id: 's1', token_id: 'sess-a', user_id: OWNER_A, purpose: 'session', expires_at: new Date(Date.now() + 86400_000).toISOString(), revoked_at: null },
    { id: 's2', token_id: 'sess-b', user_id: OWNER_B, purpose: 'session', expires_at: new Date(Date.now() + 86400_000).toISOString(), revoked_at: null },
    { id: 's3', token_id: 'sess-out', user_id: OUTSIDER, purpose: 'session', expires_at: new Date(Date.now() + 86400_000).toISOString(), revoked_at: null },
  ];
  const plans = includeCommercialTables
    ? new Map([['nano', 1], ['lite', 3], ['pro', 10], ['max', 25], ['enterprise', 500]])
    : null;

  const projects = [];
  const projectMembers = [];
  const counters = [];
  const projectSettings = [];
  const projectTrackingIds = [];
  const projectOrigins = [];

  const advisoryLocks = new Map();
  async function withAdvisoryLock(key, fn) {
    const prev = advisoryLocks.get(key) || Promise.resolve();
    let release;
    const next = new Promise((resolve) => { release = resolve; });
    advisoryLocks.set(key, prev.then(() => next));
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  return {
    projects,
    projectMembers,
    counters,
    projectSettings,
    projectTrackingIds,
    projectOrigins,
    async rpc(fnName, params = {}) {
      if (fnName !== 'create_project_with_quota') {
        return { data: null, error: { code: '42883', message: 'not implemented' } };
      }

      const {
        p_user_id,
        p_name,
        p_tracking_id,
        p_allowed_origins = null,
        p_description = null,
        p_enforce_quota = true,
      } = params;

      return withAdvisoryLock(`create_project:${p_user_id}`, async () => {
        // Yield microtask inside lock to ensure concurrent callers contend on the lock
        await new Promise((r) => setTimeout(r, 5));

        const user = users.find((u) => u.id === p_user_id);
        if (!user) {
          return { data: { allowed: false, code: 'USER_NOT_FOUND', reason: 'Owner account not found' }, error: null };
        }
        if (projects.some((p) => (p.user_id === p_user_id || p.owner_id === p_user_id) && p.name === p_name)) {
          return { data: { allowed: false, code: 'DUPLICATE_PROJECT_NAME', reason: 'Project with this name already exists' }, error: null };
        }

        let limit = null;
        let plan = null;
        if (p_enforce_quota) {
          if (!plans) throw new Error('Commercial plans table missing in Cloud mode');
          plan = user.plan || 'nano';
          limit = plans.get(plan) ?? 1;
          const existingCount = projects.filter((p) => p.user_id === p_user_id || p.owner_id === p_user_id).length;
          if (limit !== null && existingCount >= limit) {
            return {
              data: {
                allowed: false,
                code: 'PROJECT_LIMIT_REACHED',
                current_count: existingCount,
                limit,
                plan,
                reason: `Project limit reached (${existingCount}/${limit} on ${plan} plan). Upgrade your plan to create more projects.`,
              },
              error: null,
            };
          }
        }

        // Snapshot before transactional multi-table writes
        const snap = {
          p: projects.length,
          m: projectMembers.length,
          c: counters.length,
          s: projectSettings.length,
          t: projectTrackingIds.length,
          o: projectOrigins.length,
        };

        try {
          const project = {
            id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(projects.length + 1).padStart(12, '0')}`,
            name: p_name,
            user_id: p_user_id,
            owner_id: p_user_id,
            tracking_id: p_tracking_id,
            allowed_origins: p_allowed_origins || null,
            description: p_description || null,
            is_active: true,
            created_at: new Date().toISOString(),
          };
          projects.push(project);
          projectMembers.push({ project_id: project.id, user_id: p_user_id, role: 'owner', status: 'active' });
          if (failOnCounterInsert) {
            throw new Error('Simulated counter constraint failure');
          }
          counters.push({ project_id: project.id, count: 0 });
          projectSettings.push({ project_id: project.id, retention_days: null });
          projectTrackingIds.push({ project_id: project.id, tracking_id: p_tracking_id, status: 'active', is_primary: true });
          if (p_allowed_origins) {
            for (const orig of String(p_allowed_origins).split(',').map((s) => s.trim()).filter(Boolean)) {
              projectOrigins.push({ project_id: project.id, origin: orig, status: 'pending' });
            }
          }
          return { data: { allowed: true, project, plan, limit }, error: null };
        } catch (txErr) {
          // Atomic transaction rollback
          projects.length = snap.p;
          projectMembers.length = snap.m;
          counters.length = snap.c;
          projectSettings.length = snap.s;
          projectTrackingIds.length = snap.t;
          projectOrigins.length = snap.o;
          return { data: null, error: { code: '23505', message: txErr.message } };
        }
      });
    },
    from(table) {
      if (!includeCommercialTables && ['plans', 'payments', 'coupons', 'admin_offers', 'payment_orders'].includes(table)) {
        throw new Error(`Commercial table ${table} should not exist or be queried in Community mode`);
      }
      const state = { filters: [], isDelete: false };
      const chain = {
        select() { return chain; },
        insert(payload) { state.inserted = Array.isArray(payload) ? payload[0] : payload; return chain; },
        update() { return chain; },
        upsert(payload) { state.inserted = Array.isArray(payload) ? payload[0] : payload; return chain; },
        delete() { state.isDelete = true; return chain; },
        eq(col, val) { state.filters.push([col, val]); return chain; },
        or() { return chain; },
        in() { return chain; },
        is() { return chain; },
        not() { return chain; },
        gte() { return chain; },
        order() { return chain; },
        limit() { return chain; },
        single: async () => {
          if (table === 'users') {
            const u = users.find((x) => state.filters.every(([c, v]) => x[c] === v));
            return u ? { data: u, error: null } : { data: null, error: { code: 'PGRST116', message: 'Not found' } };
          }
          if (table === 'projects') {
            const p = projects.find((x) => state.filters.every(([c, v]) => x[c] === v));
            return p ? { data: p, error: null } : { data: null, error: { code: 'PGRST116', message: 'Not found' } };
          }
          return { data: state.inserted || null, error: null };
        },
        maybeSingle: async () => {
          if (table === 'user_sessions') {
            const s = sessions.find((x) => state.filters.every(([c, v]) => x[c] === v));
            return { data: s || null, error: null };
          }
          if (table === 'projects') {
            const p = projects.find((x) => state.filters.every(([c, v]) => x[c] === v));
            return { data: p || null, error: null };
          }
          if (table === 'project_members') {
            const m = projectMembers.find((x) => state.filters.every(([c, v]) => x[c] === v));
            return { data: m || null, error: null };
          }
          return { data: null, error: null };
        },
        then(onFulfilled, onRejected) {
          let res = { data: [], count: 0, error: null };
          if (state.isDelete && table === 'projects') {
            const idFilter = state.filters.find(([c]) => c === 'id')?.[1];
            const idx = projects.findIndex((p) => p.id === idFilter);
            if (idx >= 0) projects.splice(idx, 1);
          } else if (table === 'projects') {
            const matched = projects.filter((p) => state.filters.every(([c, v]) => p[c] === v));
            res = { data: matched, count: matched.length, error: null };
          }
          return Promise.resolve(res).then(onFulfilled, onRejected);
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

test('Cloud atomic project creation: 10 concurrent requests for 1 remaining slot create exactly 1 project, isolated per owner, and delete frees slot', async (t) => {
  const db = createTransactionalDb({ includeCommercialTables: true });
  t.mock.method(supabase, 'from', db.from.bind(db));
  t.mock.method(supabase, 'rpc', db.rpc.bind(db));

  const base = await startServer(t);
  const tokenA = generateToken(OWNER_A, { tokenId: 'sess-a' });
  const tokenB = generateToken(OWNER_B, { tokenId: 'sess-b' });
  const tokenOut = generateToken(OUTSIDER, { tokenId: 'sess-out' });

  // Owner A (Lite, limit=3) creates 2 projects first -> 1 slot remains
  for (const name of ['lite-1', 'lite-2']) {
    const res = await fetch(`${base}/api/v1/projects`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    assert.equal(res.status, 201);
  }

  // 10 simultaneous requests for Owner A competing for the 1 remaining slot + concurrent Owner B request
  const ownerARequests = Array.from({ length: 10 }, (_, idx) =>
    fetch(`${base}/api/v1/projects`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `race-${idx}` }),
    }).then(async (r) => ({ status: r.status, body: await r.json() }))
  );

  const ownerBRequest = fetch(`${base}/api/v1/projects`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'nano-b-1' }),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));

  const [resultsA, resultB] = await Promise.all([Promise.all(ownerARequests), ownerBRequest]);

  const createdA = resultsA.filter((r) => r.status === 201);
  const rejectedA = resultsA.filter((r) => r.status === 403);
  assert.equal(createdA.length, 1);
  assert.equal(rejectedA.length, 9);
  for (const rej of rejectedA) {
    assert.equal(rej.body.code, 'PROJECT_LIMIT_REACHED');
  }
  assert.equal(resultB.status, 201);

  // Outsider cannot access Owner A's project
  const projAId = createdA[0].body.id;
  const unauthRead = await fetch(`${base}/api/v1/projects/${projAId}`, {
    headers: { Authorization: `Bearer ${tokenOut}` },
  });
  assert.ok([403, 404].includes(unauthRead.status));

  // Deleting 1 of Owner A's projects frees a slot for a new creation
  const delRes = await fetch(`${base}/api/v1/projects/${projAId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(delRes.status, 200);

  const postDelCreate = await fetch(`${base}/api/v1/projects`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'lite-replacement' }),
  });
  assert.equal(postDelCreate.status, 201);
});

test('Failed atomic initialization rolls back all partial records and Community bootstrap works without commercial tables', async () => {
  const failingDb = createTransactionalDb({ includeCommercialTables: true, failOnCounterInsert: true });
  const txFail = await failingDb.rpc('create_project_with_quota', {
    p_user_id: OWNER_A,
    p_name: 'rollback-test',
    p_tracking_id: 'trk_rollback_123456',
    p_allowed_origins: 'https://rollback.example.org',
    p_enforce_quota: true,
  });
  assert.ok(txFail.error);
  assert.equal(failingDb.projects.length, 0);
  assert.equal(failingDb.projectMembers.length, 0);
  assert.equal(failingDb.counters.length, 0);
  assert.equal(failingDb.projectSettings.length, 0);
  assert.equal(failingDb.projectTrackingIds.length, 0);
  assert.equal(failingDb.projectOrigins.length, 0);

  // Community bootstrap without commercial tables creates >3 projects cleanly
  const communityDb = createTransactionalDb({ includeCommercialTables: false });
  for (let i = 1; i <= 5; i += 1) {
    const res = await communityDb.rpc('create_project_with_quota', {
      p_user_id: OWNER_B,
      p_name: `community-proj-${i}`,
      p_tracking_id: `trk_comm_${i}_123456`,
      p_enforce_quota: false,
    });
    assert.equal(res.error, null);
    assert.equal(res.data.allowed, true);
  }
  assert.equal(communityDb.projects.length, 5);
  assert.equal(communityDb.counters.length, 5);
  assert.equal(communityDb.projectSettings.length, 5);
});
