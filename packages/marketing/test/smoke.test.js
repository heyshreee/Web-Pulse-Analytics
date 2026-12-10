import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PLANS, CANONICAL_DOMAINS, DEFAULT_DEV_URLS } from '@webpulse/constants';
import {
  plans,
  individualPlans,
  enterprisePlan,
  formatINR,
  getPlanById,
} from '../src/data/plans.js';
import { getCanonicalAppUrl } from '../src/utils/urls.js';
import { getApiUrl, getSocketUrl, isSocketEnabled } from '../src/utils/api.js';
import { MARKETING_LINKS } from '../src/data/marketingNav.js';
import { docsNav, resolveActiveTo } from '../src/pages/docs/docsNav.js';

describe('Marketing Site Smoke & Contract Tests', () => {
  const origWindow = globalThis.window;

  beforeEach(() => {
    globalThis.window = {
      location: {
        hostname: 'localhost',
        origin: 'http://localhost:5174',
        pathname: '/',
        search: '',
      },
    };
  });

  afterEach(() => {
    globalThis.window = origWindow;
  });

  it('derives all 5 plan tiers consistently from @webpulse/constants', () => {
    expect(plans.map((p) => p.id)).toEqual(['nano', 'lite', 'pro', 'max', 'enterprise']);
    expect(individualPlans).toHaveLength(4);
    expect(enterprisePlan?.id).toBe('enterprise');

    expect(getPlanById('free')?.id).toBe('nano');
    expect(getPlanById('basic')?.id).toBe('lite');
    expect(getPlanById('business')?.id).toBe('max');
    expect(getPlanById('pro')?.amount).toBe(PLANS.pro.price);
    expect(getPlanById('max')?.amount).toBe(PLANS.max.price);
    expect(getPlanById('nonexistent')).toBeUndefined();

    for (const plan of plans) {
      expect(plan.limits.some((l) => l.label === 'Allowed domains / project')).toBe(true);
    }

    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(1999)).toBe('₹1,999');
    expect(formatINR('custom')).toBe('Custom');
  });

  it('resolves canonical URLs for local dev and production hosts', () => {
    expect(getCanonicalAppUrl('v1')).toBe(DEFAULT_DEV_URLS.APP_V1);
    expect(getCanonicalAppUrl('v2')).toBe(DEFAULT_DEV_URLS.APP_V2_BETA);
    expect(getCanonicalAppUrl('marketing')).toBe(DEFAULT_DEV_URLS.MARKETING);

    globalThis.window.location.hostname = 'www.webpulseanalytics.tech';
    expect(getCanonicalAppUrl('v1')).toBe(CANONICAL_DOMAINS.APP_V1);
    expect(getCanonicalAppUrl('v2')).toBe(CANONICAL_DOMAINS.APP_V2_BETA);
    expect(getCanonicalAppUrl('marketing')).toBe(CANONICAL_DOMAINS.MARKETING);
  });

  it('resolves API and Socket.IO URLs using backend port 3000 locally', () => {
    expect(getApiUrl()).toBe('/api/v1');
    expect(getSocketUrl()).toBe('http://localhost:3000');
    expect(isSocketEnabled()).toBe(true);

    globalThis.window.location.hostname = 'webpulseanalytics.tech';
    expect(getApiUrl()).toBe(`${CANONICAL_DOMAINS.API}/api/v1`);
    expect(getSocketUrl()).toBe(CANONICAL_DOMAINS.API);
  });

  it('exposes marketing and docs navigation entries cleanly', () => {
    expect(MARKETING_LINKS.map((l) => l.to)).toEqual([
      '/features',
      '/integrations',
      '/docs',
      '/pricing',
      '/blog',
    ]);
    expect(docsNav.length).toBeGreaterThanOrEqual(6);
    expect(resolveActiveTo('/docs/api', '', null, [])).toBe('/docs/api');
  });
});
