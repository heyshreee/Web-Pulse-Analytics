import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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
    vi.stubEnv('VITE_API_URL', '');
    vi.stubEnv('VITE_SOCKET_URL', '');
    vi.stubEnv('VITE_ENABLE_SOCKET', '');
    vi.stubEnv('VITE_APP_URL', '');
    vi.stubEnv('VITE_V1_APP_URL', '');
    vi.stubEnv('VITE_V2_APP_URL', '');
    vi.stubEnv('VITE_MARKETING_URL', '');
    vi.stubEnv('VITE_CDN_URL', '');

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
    vi.unstubAllEnvs();
    globalThis.window = origWindow;
  });

  it('derives all 5 plan tiers consistently from @webpulse/constants', () => {
    expect(plans.map((p) => p.id)).toEqual(['nano', 'lite', 'pro', 'max', 'enterprise']);
    expect(individualPlans).toHaveLength(4);
    expect(enterprisePlan?.id).toBe('enterprise');

    expect(JSON.stringify(plans)).not.toMatch(/\bBeta\b/i);
    expect(getPlanById('max').features).toContain('Alpha access');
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

    expect(
      getCanonicalAppUrl('v1', {
        env: { VITE_V1_APP_URL: 'https://custom-v1.example.com/' },
      })
    ).toBe('https://custom-v1.example.com');

    vi.stubEnv('VITE_MARKETING_URL', 'https://custom-mkt.example.com/');
    expect(getCanonicalAppUrl('marketing')).toBe('https://custom-mkt.example.com');
  });

  it('resolves API and Socket.IO URLs using backend port 3000 locally', () => {
    expect(getApiUrl()).toBe('/api/v1');
    expect(getSocketUrl()).toBe('http://localhost:3000');
    expect(isSocketEnabled()).toBe(true);

    globalThis.window.location.hostname = 'webpulseanalytics.tech';
    expect(getApiUrl()).toBe(`${CANONICAL_DOMAINS.API}/api/v1`);
    expect(getSocketUrl()).toBe(CANONICAL_DOMAINS.API);

    vi.stubEnv('VITE_API_URL', 'http://localhost:3000/api');
    expect(getApiUrl()).toBe('http://localhost:3000/api/v1');
    expect(getSocketUrl()).toBe('http://localhost:3000');

    vi.stubEnv('VITE_ENABLE_SOCKET', 'false');
    expect(isSocketEnabled()).toBe(false);
  });

  it('exposes marketing and docs navigation entries cleanly', () => {
    expect(MARKETING_LINKS.map((l) => l.to)).toEqual([
      '/features',
      'https://www.docs.webpulseanalytics.tech/',
      '/pricing',
      'https://github.com/heyshreee/Web-Pulse-Analytics/blob/main/CHANGELOG.md',
    ]);
    expect(docsNav.length).toBeGreaterThanOrEqual(6);
    expect(resolveActiveTo('/docs/api', '', null, [])).toBe('/docs/api');
  });
});
