import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPABASE_TABLE_NAMES, TYPES_PACKAGE_NAME } from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');

test('runtime exports package identifier and frozen Supabase table list', () => {
  assert.equal(TYPES_PACKAGE_NAME, '@webpulse/types');
  assert.ok(Object.isFrozen(SUPABASE_TABLE_NAMES));
  assert.ok(SUPABASE_TABLE_NAMES.length >= 25);

  const requiredTables = [
    'projects',
    'users',
    'plans',
    'visitors',
    'sessions',
    'page_views',
    'events',
    'usages',
    'counters',
    'payments',
    'notifications',
    'organization_members',
    'organization_projects',
    'organizations',
    'activity_logs',
    'audit_logs',
    'project_origins',
    'project_members',
    'project_invitations',
    'shared_reports',
    'user_sessions',
    'webhooks',
    'webhook_deliveries',
    'alpha_feature_usage',
  ];

  for (const table of requiredTables) {
    assert.ok(SUPABASE_TABLE_NAMES.includes(table), `Missing table ${table}`);
  }
});

test('database.d.ts models required Supabase tables including projects.is_pinned and RPC functions', () => {
  const dbDts = readFileSync(resolve(pkgRoot, 'src/database.d.ts'), 'utf8');

  for (const table of SUPABASE_TABLE_NAMES) {
    assert.match(dbDts, new RegExp(`\\b${table}:\\s*\\{`), `Expected ${table} in database.d.ts`);
  }

  assert.match(dbDts, /\bis_pinned:\s*boolean\s*\|\s*null/);
  assert.match(dbDts, /\barchived_at:\s*string\s*\|\s*null/);
  assert.match(dbDts, /\bconsume_monthly_event_quota:/);
  assert.match(dbDts, /\bcheck_shared_report_quota:/);
  assert.match(dbDts, /\blist_organizations:/);
  assert.match(dbDts, /\bmanage_organization:/);
  assert.match(dbDts, /\bcleanup_expired_analytics:/);
  assert.match(dbDts, /\bhas_project_access:/);
});

test('index.d.ts exports domain and API types plus Database re-exports', () => {
  const indexDts = readFileSync(resolve(pkgRoot, 'src/index.d.ts'), 'utf8');

  for (const symbol of [
    'PlanId',
    'PlanTierId',
    'PlanCatalogEntry',
    'ApiSuccess',
    'ApiError',
    'TrackingEventPayload',
    'PublicPlanSummary',
    'UserEntitlements',
  ]) {
    assert.match(
      indexDts,
      new RegExp(`export\\s+(?:type|interface)\\s+${symbol}\\b`),
      `Expected ${symbol} in index.d.ts`
    );
  }

  assert.match(indexDts, /export\s+type\s+\{[\s\S]*\bDatabase\b[\s\S]*\}\s+from\s+'\.\/database\.js'/);
});

test('Cloud status contracts match runtime table names and SQL operations', () => {
  const declarations = readFileSync(resolve(pkgRoot, 'src/database.d.ts'), 'utf8');
  const index = readFileSync(resolve(pkgRoot, 'src/index.d.ts'), 'utf8');
  const names = SUPABASE_TABLE_NAMES.filter(table => table.startsWith('status_'));
  assert.equal(names.length, 12);
  for (const name of names) assert.ok(index.includes("'" + name + "'"));
  for (const name of ['pages_api','monitors_api','configure_api','checks_api','operations_api','public_api','access','record','event_visible']) {
    assert.ok(declarations.includes('status_' + name + ': {'), name);
  }
});

test('Platform daily monitoring contracts stay isolated from customer status tables', () => {
  const declarations = readFileSync(resolve(pkgRoot, 'src/database.d.ts'), 'utf8');
  const index = readFileSync(resolve(pkgRoot, 'src/index.d.ts'), 'utf8');
  const names = SUPABASE_TABLE_NAMES.filter(table => table.startsWith('platform_'));
  assert.deepEqual(names, [
    'platform_alert_outbox',
    'platform_alert_state',
    'platform_daily_checks',
    'platform_daily_config',
    'platform_daily_runs',
    'platform_daily_services',
  ]);
  for (const name of names) {
    assert.ok(index.includes("'" + name + "'"), name);
    assert.match(declarations, new RegExp(`\\b${name}:\\s*\\{`), name);
  }
});

test('tsconfig.json and check-types script validate cleanly', async () => {
  const tsconfig = JSON.parse(readFileSync(resolve(pkgRoot, 'tsconfig.json'), 'utf8'));
  assert.equal(tsconfig.compilerOptions.strict, true);
  assert.equal(tsconfig.compilerOptions.noEmit, true);
  await import('../scripts/check-types.mjs');
});
