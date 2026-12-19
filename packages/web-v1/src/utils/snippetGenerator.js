import { generateTrackingSnippets as generate } from '@webpulse/utilities';
import { getCanonicalAppUrl } from './auth';

export { getSnippetLanguage } from '@webpulse/utilities';

export function trackerScriptUrl() {
  const origin = import.meta.env.VITE_CDN_URL ? getCanonicalAppUrl('cdn')
    : import.meta.env.VITE_MARKETING_URL || import.meta.env.DEV ? getCanonicalAppUrl('marketing')
    : globalThis.location?.origin;
  const url = new URL(origin);
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
    throw new Error('Invalid tracker origin');
  }
  return url.origin + '/tracker.js';
}

export function generateTrackingSnippets(options) {
  return generate({ cdnUrl: trackerScriptUrl(), ...options });
}

export const getSnippets = generateTrackingSnippets;
