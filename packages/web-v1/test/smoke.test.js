import { describe, it, expect } from 'vitest';
import { PLANS, CANONICAL_DOMAINS, DEFAULT_DEV_URLS } from '@webpulse/constants';
import { getSnippets, getSnippetLanguage } from '../src/utils/snippetGenerator.js';
import { plans, getPlanById, formatINR } from '../src/data/plans.js';
import { getSafeReturnUrl, getCanonicalAppUrl } from '../src/utils/auth.js';
import { getSocketUrl } from '../src/utils/api.js';

describe('V1 Dashboard Smoke Tests', () => {
  it('initializes snippetGenerator and creates valid client snippets', () => {
    const snippets = getSnippets({
      trackingId: 'test-v1-track-id',
      trackingUrl: 'http://localhost:3000/api/v1/track/test-v1-track-id',
      project: { name: 'Test Production Project' },
    });

    expect(snippets).toBeDefined();
    expect(snippets.vanilla).toContain('test-v1-track-id');
    expect(snippets.vanilla).toContain('/track/script.js');
    expect(snippets.react).toContain('test-v1-track-id');
    expect(snippets.node).toContain('test-v1-track-id');
    expect(snippets.python).toContain('test-v1-track-id');
    expect(getSnippetLanguage('react')).toBe('javascript');
    expect(getSnippetLanguage('python')).toBe('python');
  });

  it('derives V1 plan catalog and legacy aliases from @webpulse/constants', () => {
    expect(plans).toHaveLength(5);
    expect(JSON.stringify(plans)).not.toMatch(/\bBeta\b/i);
    expect(getPlanById('max').features).toContain('Alpha access');
    expect(getPlanById('free')?.id).toBe('nano');
    expect(getPlanById('basic')?.id).toBe('lite');
    expect(getPlanById('business')?.id).toBe('max');
    expect(getPlanById('max')?.amount).toBe(PLANS.max.price);
    expect(formatINR(PLANS.pro.price)).toBe('₹699');
  });

  it('uses shared safe return URL and canonical URL helpers', () => {
    expect(getSafeReturnUrl('/dashboard/billing')).toBe('/dashboard/billing');
    expect(getSafeReturnUrl('//evil.com')).toBe('/dashboard');
    expect(getSafeReturnUrl('javascript:alert(1)')).toBe('/dashboard');
    expect(getCanonicalAppUrl('v1')).toBe(DEFAULT_DEV_URLS.APP_V1);
    expect(getCanonicalAppUrl('v2')).toBe(DEFAULT_DEV_URLS.APP_V2_BETA);
    expect(CANONICAL_DOMAINS.APP_V1).toBe('https://app.webpulseanalytics.tech');
    expect(getSocketUrl()).toBe('http://localhost:3000');
  });
});
