import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { TRACKING_ID_REGEX, MAX_LEGACY_TRACKING_IDS } from '@webpulse/constants';
import { isSafeApiKey, isValidTrackingId } from '@webpulse/utilities';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET ||= 'tracking-id-alias-test-secret-0123456789';
process.env.SUPABASE_URL ||= 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_KEY ||= 'tracking-id-alias-test-service-key';

const [
  { default: createApp },
  { default: supabase },
  { generateToken },
  { generateTrackingId },
  {
    computeMigrationStatus,
    regenerateProjectTrackingId,
    revokeLegacyTrackingId,
    resolveProjectByTrackingId,
  },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/supabase.js'),
  import('../src/utils/jwt.js'),
  import('../src/utils/uuid.js'),
  import('../src/services/trackingId.service.js'),
]);

test('generateTrackingId produces unique 256-bit URL-safe trk_ IDs compatible with all validators', () => {
  const seen = new Set();
  for (let i = 0; i < 100; i++) {
    const id = generateTrackingId();
    assert.ok(id.startsWith('trk_'), 'Must start with trk_');
    assert.equal(id.length, 47, 'trk_ + 43-char base64url (32 bytes = 256 bits)');
    assert.equal(TRACKING_ID_REGEX.test(id), true);
    assert.equal(isValidTrackingId(id, { allowAuto: false }), true);
    assert.equal(isSafeApiKey(id), true);
    assert.equal(seen.has(id), false, 'Must not collide');
    seen.add(id);
  }

  // Legacy short tracking IDs and UUIDs remain valid
  assert.equal(isValidTrackingId('trk_719084467c49', { allowAuto: false }), true);
  assert.equal(isValidTrackingId('11111111-1111-4111-8111-111111111111', { allowAuto: false }), true);
});

test('missing RPCs never fall back to non-atomic writes', async (t) => {
  t.mock.method(supabase, 'rpc', async () => ({ error: { code: 'PGRST202' } }));
  const table = t.mock.method(supabase, 'from', () => assert.fail('unexpected table access'));
  const args = { project: { id: 'project', tracking_id: 'trk_current' }, trackingId: 'trk_previous' };
  for (const mutate of [regenerateProjectTrackingId, revokeLegacyTrackingId]) {
    await assert.rejects(mutate(args), { code: 'TRACKING_REGISTRY_UNAVAILABLE' });
  }
  assert.equal(table.mock.callCount(), 0);
});

test('pre-rotation events do not imply both IDs received traffic after rotation', () => {
  assert.equal(computeMigrationStatus({
    primary: { created_at: '2026-12-17T10:00:00Z', last_event_at: '2026-12-17T10:05:00Z' },
    legacyIds: [{ status: 'legacy', last_event_at: '2026-12-17T09:59:00Z' }],
  }), 'new_id_detected');
});

test('computeMigrationStatus accurately reflects real telemetry states', () => {
  assert.equal(computeMigrationStatus({ primary: { last_event_at: null }, legacyIds: [], revokedIds: [] }), 'primary_only');
  assert.equal(
    computeMigrationStatus({
      primary: { created_at: '2026-12-17T10:00:00Z', last_event_at: null },
      legacyIds: [{ status: 'legacy', last_event_at: null }],
      revokedIds: [],
    }),
    'legacy_active'
  );
  assert.equal(
    computeMigrationStatus({
      primary: { created_at: '2026-12-17T10:00:00Z', last_event_at: null },
      legacyIds: [{ status: 'legacy', last_event_at: '2026-12-17T09:50:00Z' }],
      revokedIds: [],
    }),
    'waiting_for_new_events'
  );
  assert.equal(
    computeMigrationStatus({
      primary: { created_at: '2026-12-17T10:00:00Z', last_event_at: '2026-12-17T10:05:00Z' },
      legacyIds: [{ status: 'legacy', last_event_at: null }],
      revokedIds: [],
    }),
    'new_id_detected'
  );
  assert.equal(
    computeMigrationStatus({
      primary: { created_at: '2026-12-17T10:00:00Z', last_event_at: '2026-12-17T10:05:00Z' },
      legacyIds: [{ status: 'legacy', last_event_at: '2026-12-17T10:06:00Z' }],
      revokedIds: [],
    }),
    'both_ids_receiving_traffic'
  );
  assert.equal(
    computeMigrationStatus({
      primary: { created_at: '2026-12-17T10:00:00Z', last_event_at: '2026-12-17T10:05:00Z' },
      legacyIds: [],
      revokedIds: [{ status: 'revoked', revoked_at: '2026-12-17T10:10:00Z' }],
    }),
    'previous_id_revoked'
  );
});

test('Tracking ID regeneration, legacy alias ingestion, limit enforcement, auth, and revocation', async (t) => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const viewerId = '22222222-2222-4222-8222-222222222222';
  const outsiderId = '33333333-3333-4333-8333-333333333333';
  const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const initialId = 'trk_legacy719084';

  const state = {
    project: {
      id: projectId,
      name: 'demo-site',
      user_id: ownerId,
      owner_id: ownerId,
      tracking_id: initialId,
      allowed_origins: 'https://demo.example.com',
      is_active: true,
      plan: 'pro',
      created_at: '2026-12-01T00:00:00Z',
    },
    aliases: [
      {
        id: 'alias-1',
        project_id: projectId,
        tracking_id: initialId,
        status: 'active',
        is_primary: true,
        created_by: ownerId,
        created_at: '2026-12-01T00:00:00Z',
        last_event_at: null,
        revoked_at: null,
      },
    ],
    origins: [
      { id: 'orig-1', project_id: projectId, origin: 'https://demo.example.com', status: 'verified' },
    ],
  };

  t.mock.method(supabase, 'rpc', async (fnName, args) => {
    if (fnName === 'regenerate_project_tracking_id') {
      const legacyCount = state.aliases.filter((a) => a.status === 'legacy').length;
      if (legacyCount >= (args.p_max_legacy || MAX_LEGACY_TRACKING_IDS)) {
        return { error: { message: 'LEGACY_LIMIT_REACHED' } };
      }
      for (const a of state.aliases) {
        if (a.is_primary && a.status === 'active') {
          a.status = 'legacy';
          a.is_primary = false;
        }
      }
      state.aliases.push({
        id: `alias-${state.aliases.length + 1}`,
        project_id: projectId,
        tracking_id: args.p_new_tracking_id,
        status: 'active',
        is_primary: true,
        created_by: args.p_actor_id,
        created_at: new Date().toISOString(),
        last_event_at: null,
        revoked_at: null,
      });
      state.project.tracking_id = args.p_new_tracking_id;
      return { data: [{ new_tracking_id: args.p_new_tracking_id }], error: null };
    }

    if (fnName === 'revoke_project_tracking_id') {
      if (state.project.tracking_id === args.p_tracking_id) {
        return { error: { message: 'CANNOT_REVOKE_PRIMARY' } };
      }
      const row = state.aliases.find((a) => a.tracking_id === args.p_tracking_id);
      if (!row) return { error: { message: 'TRACKING_ID_NOT_FOUND' } };
      if (row.status === 'revoked') return { error: { message: 'TRACKING_ID_ALREADY_REVOKED' } };
      row.status = 'revoked';
      row.is_primary = false;
      row.revoked_at = new Date().toISOString();
      return { data: [{ revoked_tracking_id: row.tracking_id, revoked_at: row.revoked_at }], error: null };
    }

    return { data: null, error: { code: '42883', message: 'function not mocked' } };
  });

  const audits = [];
  t.mock.method(supabase, 'from', (table) => {
    const filters = {};
    const chain = {
      select() { return chain; },
      eq(col, val) { filters[col] = val; return chain; },
      in() { return chain; },
      order() { return chain; },
      limit() { return chain; },
      insert(row) {
        if (table === 'audit_logs') audits.push(row);
        return chain;
      },
      update: () => chain,
      upsert: async () => ({ data: null, error: null }),
      async maybeSingle() {
        if (table === 'user_sessions') return { data: { revoked_at: null, expires_at: new Date(Date.now() + 3600_000).toISOString() }, error: null };
        if (table === 'users') {
          const uid = filters.id;
          return { data: { id: uid, email: `${uid}@example.org`, name: 'Test', plan: 'pro' }, error: null };
        }
        if (table === 'project_tracking_ids') {
          const found = state.aliases.find((a) => a.tracking_id === filters.tracking_id);
          return { data: found || null, error: null };
        }
        if (table === 'projects') {
          if (filters.id === projectId || filters.tracking_id === state.project.tracking_id) {
            return { data: state.project, error: null };
          }
          return { data: null, error: null };
        }
        if (table === 'project_members') {
          if (filters.user_id === viewerId) return { data: { role: 'viewer', status: 'active' }, error: null };
          return { data: null, error: null };
        }
        return { data: null, error: null };
      },
      async single() {
        return chain.maybeSingle();
      },
      then(resolve) {
        if (table === 'projects') {
          return resolve({ data: [state.project], error: null });
        }
        if (table === 'project_tracking_ids') {
          return resolve({ data: [...state.aliases], error: null });
        }
        if (table === 'project_origins') {
          return resolve({ data: [...state.origins], error: null });
        }
        return resolve({ data: [], error: null });
      },
    };
    return chain;
  });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const ownerToken = generateToken(ownerId, { tokenId: 'jti-owner' });
    const viewerToken = generateToken(viewerId, { tokenId: 'jti-viewer' });
    const outsiderToken = generateToken(outsiderId, { tokenId: 'jti-outsider' });

    // 1. Viewer cannot regenerate (403); outsider cannot access (404)
    const viewerRegen = await fetch(`${baseUrl}/api/v1/projects/${projectId}/tracking-ids/regenerate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}`, 'X-Requested-With': 'XMLHttpRequest' },
    });
    assert.equal(viewerRegen.status, 403);

    const outsiderGet = await fetch(`${baseUrl}/api/v1/projects/${projectId}/tracking-ids`, {
      headers: { Authorization: `Bearer ${outsiderToken}` },
    });
    assert.equal(outsiderGet.status, 404);

    // 2. Owner regenerates tracking ID -> new 256-bit ID, old ID preserved as legacy
    const regenRes = await fetch(`${baseUrl}/api/v1/projects/${projectId}/tracking-ids/regenerate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}`, 'X-Requested-With': 'XMLHttpRequest' },
    });
    assert.equal(regenRes.status, 200);
    const regenBody = await regenRes.json();
    assert.equal(regenBody.previousTrackingId, initialId);
    assert.ok(regenBody.trackingId.startsWith('trk_') && regenBody.trackingId.length === 47);

    // 3. Both new primary and old legacy ID resolve to the same project
    const resolvedNew = await resolveProjectByTrackingId(regenBody.trackingId);
    const resolvedOld = await resolveProjectByTrackingId(initialId);
    assert.equal(resolvedNew.project?.id, projectId);
    assert.equal(resolvedNew.isLegacy, false);
    assert.equal(resolvedOld.project?.id, projectId);
    assert.equal(resolvedOld.isLegacy, true);

    // 4. Cannot revoke primary ID (400)
    const revokePrimary = await fetch(`${baseUrl}/api/v1/projects/${projectId}/tracking-ids/revoke`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ trackingId: regenBody.trackingId }),
    });
    assert.equal(revokePrimary.status, 400);

    // 5. Revoke legacy ID -> succeeds and blocks subsequent CORS / resolution
    const revokeLegacy = await fetch(`${baseUrl}/api/v1/projects/${projectId}/tracking-ids/revoke`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ trackingId: initialId }),
    });
    assert.equal(revokeLegacy.status, 200);
    const rotations = audits.filter(row => row.action.startsWith('tracking_id.'));
    assert.deepEqual(rotations.map(row => row.action), ['tracking_id.regenerated', 'tracking_id.revoked']);
    for (const row of rotations) {
      assert.equal(row.target, projectId);
      assert.equal(typeof row.metadata, 'object');
      assert.ok(!JSON.stringify(row.metadata).includes(initialId));
      assert.ok(!JSON.stringify(row.metadata).includes(regenBody.trackingId));
    }

    const resolvedRevoked = await resolveProjectByTrackingId(initialId);
    assert.equal(resolvedRevoked.revoked, true);
    assert.equal(resolvedRevoked.project, null);

    // Revoked ID is rejected at tracking ingestion endpoint with 403 TRACKING_ID_REVOKED
    const revokedIngest = await fetch(`${baseUrl}/api/v1/track/${initialId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://demo.example.com' },
      body: JSON.stringify({ pageUrl: 'https://demo.example.com/' }),
    });
    assert.equal(revokedIngest.status, 403);
    const revokedJson = await revokedIngest.json();
    assert.equal(revokedJson.error, 'TRACKING_ID_REVOKED');

    // 6. Enforce MAX_LEGACY_TRACKING_IDS limit (5) without revoking any ID
    for (let i = 0; i < MAX_LEGACY_TRACKING_IDS; i++) {
      const r = await fetch(`${baseUrl}/api/v1/projects/${projectId}/tracking-ids/regenerate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerToken}`, 'X-Requested-With': 'XMLHttpRequest' },
      });
      assert.equal(r.status, 200);
    }
    const overLimit = await fetch(`${baseUrl}/api/v1/projects/${projectId}/tracking-ids/regenerate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}`, 'X-Requested-With': 'XMLHttpRequest' },
    });
    assert.equal(overLimit.status, 409);
    const overBody = await overLimit.json();
    assert.equal(overBody.code, 'LEGACY_LIMIT_REACHED');
  } finally {
    server.close();
  }
});
