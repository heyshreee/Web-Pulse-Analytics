import { isValidHttpOrigin } from './urls.js';
import { CANONICAL_DOMAINS } from '@webpulse/constants';

// Accept one policy value only. Never send the customer's policy to a server.
export function addWebPulseSources(input = '', { script = CANONICAL_DOMAINS.CDN, connect = CANONICAL_DOMAINS.API } = {}) {
  if (!isValidHttpOrigin(script) || !isValidHttpOrigin(connect)) {
    return { error: 'Check the tracker and API addresses before editing your policy.' };
  }
  const value = input.trim().replace(/^content-security-policy:\s*/i, '');
  const error = 'Use a single policy without duplicate directives. For nonces, hashes or strict policies, ask your site administrator to add WebPulse.';
  if (/[,\r\n]|'(strict-dynamic|nonce-|sha(256|384|512)-)/i.test(value)) return { error };
  const directives = new Map();
  for (const part of value.split(';')) {
    if (!part.trim()) continue;
    const [key, ...sources] = part.trim().split(/\s+/);
    const name = key.toLowerCase();
    if (!/^[a-z][a-z0-9-]*$/.test(name) || directives.has(name)) return { error };
    directives.set(name, sources);
  }
  for (const [name, host] of [
    [directives.has('script-src-elem') ? 'script-src-elem' : 'script-src', script],
    ['connect-src', connect],
  ]) {
    const previous = directives.get(name) ?? directives.get('default-src');
    if (directives.size && value && !previous) {
      return { error: 'This policy leaves a source list unrestricted. Review the two WebPulse sources manually before changing it.' };
    }
    const sources = previous ?? ["'self'"];
    if (!sources.length || sources.some(s => s.toLowerCase() === "'none'")) return { error };
    directives.set(name, [...new Set([...sources, host])]);
  }
  return { policy: [...directives].map(parts => parts.flat().join(' ') + ';').join(' ') };
}
