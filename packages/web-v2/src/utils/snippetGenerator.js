import { generateTrackingSnippets as generate } from '@webpulse/utilities';
import { absoluteApiUrl } from './api';

export { getSnippetLanguage } from '@webpulse/utilities';

export function trackerScriptUrl() {
  const origin = import.meta.env.VITE_CDN_URL?.trim() || import.meta.env.VITE_MARKETING_URL?.trim()
    || globalThis.location?.origin || new URL(absoluteApiUrl()).origin;
  const url = new URL(origin);
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin.replace(/\/+$/, '')) {
    throw new Error('Invalid tracker origin');
  }
  return url.origin + '/tracker.js';
}

export function generateTrackingSnippets(options) {
  return generate({
    cdnUrl: trackerScriptUrl(),
    ...(!options?.trackingUrl && { apiBaseUrl: absoluteApiUrl() }),
    ...options,
  });
}

export const getSnippets = generateTrackingSnippets;

export function installationSnippet(trackingId) {
  if (!trackingId) return '';
  return generateTrackingSnippets({ trackingId }).html;
}
