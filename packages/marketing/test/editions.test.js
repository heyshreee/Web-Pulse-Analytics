import { validateFrontend } from '../../../scripts/frontend-environment.mjs';
import { expect, test, vi } from 'vitest';
import { listPublicPlans } from '@webpulse/constants';
import { cloudPlanRows, formatINR } from '../src/data/plans';
import { commerceFromMeta } from '../src/utils/useCommerce';

test('Help Center matches the public plan catalog', () => {
  const catalog = listPublicPlans();
  expect(cloudPlanRows).toHaveLength(catalog.length);
  catalog.forEach(({ id, name, price, limits }, index) => {
    expect(cloudPlanRows[index]).toEqual(id === 'enterprise'
      ? [name, 'Custom', 'Negotiated', 'Custom', 'Custom']
      : [name, formatINR(price), limits.monthlyViews.toLocaleString('en-US'),
          String(limits.projectLimit), String(limits.allowedOriginsLimit)]);
  });
});

test('commercial actions require explicit positive capabilities', () => {
  const enabled = { cloudMode: true, billingEnabled: true, promotionsEnabled: true };
  for (const meta of [null, {}, { ...enabled, cloudMode: false }, { ...enabled, billingEnabled: false },
    { ...enabled, billingEnabled: 'true' }]) {
    expect(commerceFromMeta(meta)).toEqual({ billing: false, promotions: false });
  }
  expect(commerceFromMeta(enabled)).toEqual({ billing: true, promotions: true });
  expect(commerceFromMeta({ ...enabled, promotionsEnabled: false })).toEqual({ billing: true, promotions: false });
});

test('custom installation uses separate API and tracker hosts', async () => {
  vi.stubEnv('VITE_API_URL', 'https://collector.example.test/api/v1/');
  vi.stubEnv('VITE_CDN_URL', 'https://assets.example.test');
  try {
    vi.resetModules();
    const urls = await import('../src/utils/urls');
    expect(urls.API_DOMAIN).toBe('https://collector.example.test');
    expect(urls.TRACKER_URL).toBe('https://assets.example.test/tracker.js');
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});

test('browser secrets are rejected even without a deployment stage', () => {
  for (const stage of [undefined, 'development', 'production', 'preview']) {
    expect(() => validateFrontend({ VITE_JWT_SECRET: 'dummy' }, stage)).toThrow(/Remove server/);
  }
});
