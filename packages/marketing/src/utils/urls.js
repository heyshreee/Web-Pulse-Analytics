/**
 * Helper to determine default base URL based on runtime environment.
 * Delegates canonical domain & env fallback resolution to `@webpulse/utilities`.
 */
import { getCanonicalAppUrl as sharedGetCanonicalAppUrl } from '@webpulse/utilities';

export function getCanonicalAppUrl(type = 'v1') {
  return sharedGetCanonicalAppUrl(type, { env: import.meta.env });
}
