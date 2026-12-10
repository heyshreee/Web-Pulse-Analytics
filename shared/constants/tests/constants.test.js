import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as constants from '../src/index.js';
import {
  PLANS,
  PLAN_ORDER,
  PLAN_TIER_IDS,
  LEGACY_PLAN_ALIASES,
  normalizePlanId,
  getPlanConfig,
  getPlanLimits,
  hasFeature,
  hasSurfaceAccess,
  listPublicPlans,
  CANONICAL_DOMAINS,
  PRODUCTION_ORIGINS,
  DEVELOPMENT_ORIGINS,
  TRUSTED_HOSTS,
  TRACKING_ROUTES,
  PUBLIC_TRACKING_PATH_PREFIXES,
  API_ROUTES,
  TRACKING_ID_REGEX,
  API_KEY_PREFIX,
  ALLOWED_TRACK_SITE_VALUES,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');

test('has zero external runtime dependencies in package.json', () => {
  const pkg = JSON.parse(readFileSync(resolve(pkgRoot, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

test('plan catalog defines all 5 canonical tiers matching backend config', () => {
  assert.deepEqual(PLAN_ORDER, ['nano', 'lite', 'pro', 'max', 'enterprise']);
  assert.deepEqual(PLAN_TIER_IDS, PLAN_ORDER);
  assert.deepEqual(Object.keys(PLANS), ['nano', 'lite', 'pro', 'max', 'enterprise']);

  assert.equal(PLANS.nano.price_inr, 0);
  assert.equal(PLANS.nano.limits.monthly_events, 10000);
  assert.equal(PLANS.nano.limits.origins_per_project, 3);
  assert.equal(PLANS.lite.price_inr, 199);
  assert.equal(PLANS.lite.limits.monthly_events, 100000);
  assert.equal(PLANS.lite.limits.origins_per_project, 10);
  assert.equal(PLANS.pro.price_inr, 699);
  assert.equal(PLANS.pro.limits.monthly_events, 1000000);
  assert.equal(PLANS.max.price_inr, 1999);
  assert.equal(PLANS.max.limits.monthly_events, 2000000);
  assert.equal(PLANS.max.limits.origins_per_project, 50);
  assert.equal(PLANS.max.limits.team_members, 25);
  assert.equal(PLANS.enterprise.price, 'custom');
  assert.equal(PLANS.enterprise.limits.monthly_events, 50000000);

  assert.ok(Object.isFrozen(PLANS));
  assert.ok(Object.isFrozen(PLANS.nano.limits));
  assert.ok(Object.isFrozen(PLANS.max.features));
});

test('normalizePlanId maps legacy aliases and falls back safely to nano', () => {
  assert.deepEqual(LEGACY_PLAN_ALIASES, {
    free: 'nano',
    basic: 'lite',
    business: 'max',
  });

  assert.equal(normalizePlanId('free'), 'nano');
  assert.equal(normalizePlanId('FREE'), 'nano');
  assert.equal(normalizePlanId('basic'), 'lite');
  assert.equal(normalizePlanId('business'), 'max');
  assert.equal(normalizePlanId(' pro '), 'pro');
  assert.equal(normalizePlanId('enterprise'), 'enterprise');
  assert.equal(normalizePlanId('unknown-plan'), 'nano');
  assert.equal(normalizePlanId(null), 'nano');
  assert.equal(normalizePlanId(undefined), 'nano');
  assert.equal(normalizePlanId(''), 'nano');
});

test('plan helpers resolve limits, features, surface access, and public plan list', () => {
  assert.equal(getPlanConfig('basic').id, 'lite');
  const proLimits = getPlanLimits('pro');
  assert.equal(proLimits.monthlyViews, 1000000);
  assert.equal(proLimits.allowedOriginsLimit, 10);
  assert.equal(proLimits.liveLogs, true);

  assert.equal(hasFeature('nano', 'globe_analyze'), false);
  assert.equal(hasFeature('lite', 'globe_analyze'), true);
  assert.equal(hasFeature('pro', 'webhooks'), true);
  assert.equal(hasSurfaceAccess('lite', 'v2_beta'), false);
  assert.equal(hasSurfaceAccess('pro', 'v2_beta'), true);
  assert.equal(hasSurfaceAccess('pro', 'alpha'), false);
  assert.equal(hasSurfaceAccess('business', 'alpha'), true);

  const publicPlans = listPublicPlans();
  assert.equal(publicPlans.length, 5);
  assert.equal(publicPlans[4].price_usd, 'custom');
  assert.equal(publicPlans[4].limits.monthlyViews, 'custom');
});

test('canonical domains, trusted hosts, and routes match production architecture', () => {
  assert.equal(CANONICAL_DOMAINS.MARKETING, 'https://webpulseanalytics.tech');
  assert.equal(CANONICAL_DOMAINS.APP_V1, 'https://app.webpulseanalytics.tech');
  assert.equal(CANONICAL_DOMAINS.APP_V2_BETA, 'https://beta.webpulseanalytics.tech');
  assert.equal(CANONICAL_DOMAINS.API, 'https://api.webpulseanalytics.tech');
  assert.equal(CANONICAL_DOMAINS.CDN_TRACKER_URL, 'https://cdn.webpulseanalytics.tech/tracker.js');

  for (const origin of [
    'https://webpulseanalytics.tech',
    'https://www.webpulseanalytics.tech',
    'https://app.webpulseanalytics.tech',
    'https://beta.webpulseanalytics.tech',
    'https://api.webpulseanalytics.tech',
  ]) {
    assert.ok(PRODUCTION_ORIGINS.includes(origin));
  }

  assert.ok(DEVELOPMENT_ORIGINS.includes('http://localhost:5173'));
  assert.ok(DEVELOPMENT_ORIGINS.includes('http://localhost:5175'));
  assert.ok(TRUSTED_HOSTS instanceof Set);
  assert.ok(TRUSTED_HOSTS.has('app.webpulseanalytics.tech'));
  assert.ok(TRUSTED_HOSTS.has('beta.webpulseanalytics.tech'));
  assert.equal(TRUSTED_HOSTS.has('evil.com'), false);

  assert.equal(TRACKING_ROUTES.V1_SCRIPT, '/api/v1/track/script.js');
  assert.equal(TRACKING_ROUTES.V1_EVENTS, '/api/v1/track/events');
  assert.equal(TRACKING_ROUTES.V1_SITE, '/api/v1/track/:siteId');
  assert.equal(TRACKING_ROUTES.ANALYTICS_COUNT, '/api/v1/analytics/count');
  assert.equal(TRACKING_ROUTES.LEGACY_EVENTS, '/api/track/events');
  assert.equal(TRACKING_ROUTES.LEGACY_SITE, '/api/track/:siteId');
  assert.ok(PUBLIC_TRACKING_PATH_PREFIXES.includes('/api/track'));
  assert.ok(PUBLIC_TRACKING_PATH_PREFIXES.includes('/api/v1/track'));
  assert.equal(API_ROUTES.AUTH.SESSION, '/api/v1/auth/session');
});

test('tracking validation constants match trk_/UUID/wpk_/auto formats and reject injection', () => {
  assert.equal(API_KEY_PREFIX, 'wpk_');
  assert.deepEqual(ALLOWED_TRACK_SITE_VALUES, ['auto']);
  assert.equal(TRACKING_ID_REGEX.test('trk_719084467c49'), true);
  assert.equal(TRACKING_ID_REGEX.test('11111111-1111-4111-8111-111111111111'), true);
  assert.equal(TRACKING_ID_REGEX.test('trk_1,id.eq.2'), false);
  assert.equal(TRACKING_ID_REGEX.test('";alert(1);//'), false);
  assert.ok(Object.keys(constants).length > 15);
});
