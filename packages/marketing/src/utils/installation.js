import { isValidTrackingId } from '@webpulse/utilities';

function origin(value) {
  if (!/^https?:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function installationSnippet(site, api, id) {
  const tracker = origin(site.trim());
  const backend = origin(api.trim());
  if (!tracker || !backend) return { error: 'Enter HTTPS origins without paths. Localhost and 127.0.0.1 also accept HTTP.' };
  const key = id.trim();
  if (key && !isValidTrackingId(key, { allowAuto: false })) {
    return { error: 'Use your public tracking ID (trk_… or UUID). Never enter an API key.' };
  }
  return { code: `<script defer
  src="${tracker}/tracker.js"
  data-api="${backend}/api/v1"
  data-site="${key || 'YOUR_TRACKING_ID'}"></script>` };
}
