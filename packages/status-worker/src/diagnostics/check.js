import { createRequire } from 'node:module';
import { permitted, probe } from '../probe.js';

export function validate(check) {
  if (
    !check ||
    !['dns', 'certificate', 'tcp', 'browser'].includes(check.kind) ||
    !/^https:\/\/[a-z0-9.-]+\//.test(check.url) ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(check.challenge) ||
    (check.kind === 'dns' && (typeof check.address !== 'string' || !permitted(check.address))) ||
    (check.kind === 'certificate' &&
      (!Number.isInteger(check.minimumDays) || check.minimumDays < 0 || check.minimumDays > 365)) ||
    (check.kind === 'browser' &&
      (typeof check.contains !== 'string' || !check.contains.trim() || check.contains.length > 160))
  )
    throw Error('Invalid diagnostic');
}

// Only inspect a bounded copy. Browser processes receive no service environment,
// navigation, remote subresources, page scripts, persistent state or operator keys.
export async function rendered(html, needle, signal) {
  let browser;
  try {
    signal.throwIfAborted();
    const { webkit } = createRequire(import.meta.url)('playwright-core');
    const env = Object.fromEntries(
      ['SystemRoot', 'TEMP', 'TMP', 'HOME', 'PATH', 'USERPROFILE', 'LOCALAPPDATA', 'PLAYWRIGHT_BROWSERS_PATH']
        .filter((k) => process.env[k])
        .map((k) => [k, process.env[k]]),
    );
    browser = await webkit.launch({ env, timeout: 4000 });
    const stop = () => browser.close().catch(() => {});
    signal.addEventListener('abort', stop, { once: true });
    try {
      signal.throwIfAborted();
      const page = await browser.newPage({
        offline: true,
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        acceptDownloads: false,
      });
      await page.route('**/*', (route) => route.abort());
      if (/<meta\b[^>]*http-equiv/i.test(html)) return { outcome: 'unexpected_document' };
      await page.setContent(
        '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;; base-uri &apos;none&apos;; form-action &apos;none&apos;">' +
          html,
        { timeout: 3000 },
      );
      const body = await page.locator('body').innerText({ timeout: 1000 });
      return { outcome: body.includes(needle) ? 'ok' : 'mismatch' };
    } finally {
      signal.removeEventListener('abort', stop);
    }
  } catch {
    return { outcome: 'worker' };
  } finally {
    await browser?.close().catch(() => {});
  }
}

export async function diagnose(check, network = { resolver: undefined, dial: undefined, ca: undefined }) {
  validate(check);
  const { kind, url, challenge, address, minimumDays, contains } = check;
  const job = { url, challenge, timeout: 10000, expected: 200 };
  const inspect = kind === 'browser' ? (html, signal) => rendered(html, contains, signal) : undefined;
  const result = await probe(
    job,
    new AbortController().signal,
    async () => true,
    network.resolver,
    network.dial,
    undefined,
    network.ca,
    { kind, address, minimumDays, inspect },
  );
  const state = ['worker', 'dns', 'unverified', 'blocked'].includes(result.outcome)
    ? 'gap'
    : result.outcome === 'ok'
      ? 'up'
      : 'down';
  return { state, reason: result.outcome, ...('days' in result ? { days: result.days } : {}) };
}
