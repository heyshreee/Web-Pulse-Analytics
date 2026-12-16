import { describe, it, expect } from 'vitest';
import { CANONICAL_DOMAINS, DEFAULT_DEV_URLS } from '@webpulse/constants';
import { getSnippets, getSnippetLanguage } from '../src/utils/snippetGenerator.js';
import { getSafeReturnUrl, getCanonicalAppUrl } from '../src/utils/auth.js';
import { getSocketUrl } from '../src/utils/api.js';

describe('V2 Beta Dashboard Smoke Tests', () => {
  it('initializes snippetGenerator and creates valid client snippets', () => {
    const snippets = getSnippets({
      trackingId: 'test-v2-track-id',
      trackingUrl: 'http://localhost:3000/api/v1/track/test-v2-track-id',
      project: { name: 'Test Beta Observatory' },
    });

    expect(snippets).toBeDefined();
    expect(snippets.vanilla).toContain('test-v2-track-id');
    expect(snippets.vanilla).toContain('/track/script.js');
    expect(snippets.react).toContain('test-v2-track-id');
    expect(snippets.node).toContain('test-v2-track-id');
    expect(snippets.python).toContain('test-v2-track-id');
    expect(getSnippetLanguage('react')).toBe('javascript');
    expect(getSnippetLanguage('python')).toBe('python');
  });

  it('uses shared safe return URL, canonical URLs, and backend port 3000 for Socket.IO', () => {
    expect(getSafeReturnUrl('/dashboard/visitors')).toBe('/dashboard/visitors');
    expect(getSafeReturnUrl('//attacker.example')).toBe('/dashboard');
    expect(getCanonicalAppUrl('v1')).toBe(DEFAULT_DEV_URLS.APP_V1);
    expect(getCanonicalAppUrl('v2')).toBe(DEFAULT_DEV_URLS.APP_V2_BETA);
    expect(getCanonicalAppUrl('marketing')).toBe(DEFAULT_DEV_URLS.MARKETING);
    expect(CANONICAL_DOMAINS.APP_V2_BETA).toBe('https://beta.webpulseanalytics.tech');
    expect(getSocketUrl()).toBe('http://localhost:3000');
  });
});
