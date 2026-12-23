// Pure, runtime-agnostic daily platform probe engine.
// Runs identically in Supabase Edge Functions (Deno) and Node.js 24 tests.
// Enforces fixed approved targets, bounded concurrency/attempts/time/bytes,
// manual redirects, constant-time bearer auth, and zero raw body retention.

export type DailyOutcome = 'operational' | 'failed' | 'unknown' | 'maintenance';

export interface DailyTarget {
  readonly id: 'marketing' | 'v1' | 'v2' | 'api' | 'cdn' | 'docs' | 'database' | 'authentication';
  readonly name: string;
  readonly url: string;
  readonly maxBytes: number;
  readonly expectedTitle?: string;
  readonly kind: 'html_shell' | 'api_health' | 'tracker_js' | 'diagnostic_component';
  readonly component?: 'database' | 'authentication';
}

export interface ProbeResult {
  readonly serviceId: DailyTarget['id'];
  readonly outcome: DailyOutcome;
  readonly reasonCode: string;
  readonly httpCode: number | null;
  readonly latencyMs: number | null;
  readonly attemptCount: number;
  readonly observedAt: string;
}

export interface AttemptOutcome {
  readonly outcome: 'operational' | 'failed' | 'unknown';
  readonly reasonCode: string;
  readonly httpCode: number | null;
  readonly latencyMs: number;
  readonly retryable: boolean;
}

export const LIMITS = Object.freeze({
  concurrency: 4,
  maxAttempts: 3,
  attemptTimeoutMs: 5000,
  totalBudgetMs: 120_000,
  maxBodyBytes: 65_536,
  retryDelayMs: 500,
});

// Approved public endpoints only. Note: docs MUST target www.docs (canonical)
// because bare docs.webpulseanalytics.tech redirects with manual redirects disabled.
export const PUBLIC_TARGETS: readonly DailyTarget[] = Object.freeze([
  {
    id: 'marketing',
    name: 'Website',
    url: 'https://www.webpulseanalytics.tech/',
    maxBytes: LIMITS.maxBodyBytes,
    expectedTitle: 'WebPulse Analytics - Understand your traffic, not your users',
    kind: 'html_shell',
  },
  {
    id: 'v1',
    name: 'Dashboard',
    url: 'https://app.webpulseanalytics.tech/',
    maxBytes: LIMITS.maxBodyBytes,
    expectedTitle: 'WebPulse — Real-time web analytics',
    kind: 'html_shell',
  },
  {
    id: 'v2',
    name: 'Beta dashboard',
    url: 'https://beta.webpulseanalytics.tech/',
    maxBytes: LIMITS.maxBodyBytes,
    expectedTitle: 'WebPulse (Beta) — Real-time web analytics',
    kind: 'html_shell',
  },
  {
    id: 'api',
    name: 'API health endpoint',
    url: 'https://api.webpulseanalytics.tech/health',
    maxBytes: 16_384,
    kind: 'api_health',
  },
  {
    id: 'cdn',
    name: 'Tracker CDN',
    url: 'https://cdn.webpulseanalytics.tech/tracker.js',
    maxBytes: LIMITS.maxBodyBytes,
    kind: 'tracker_js',
  },
  {
    id: 'docs',
    name: 'Documentation',
    url: 'https://www.docs.webpulseanalytics.tech/',
    maxBytes: LIMITS.maxBodyBytes,
    expectedTitle: 'WebPulse Analytics - Understand your traffic, not your users',
    kind: 'html_shell',
  },
]);

export const DIAGNOSTIC_TARGETS: readonly DailyTarget[] = Object.freeze([
  {
    id: 'database',
    name: 'Database',
    url: 'https://api.webpulseanalytics.tech/health/ready',
    maxBytes: 16_384,
    kind: 'diagnostic_component',
    component: 'database',
  },
  {
    id: 'authentication',
    name: 'Authentication',
    url: 'https://api.webpulseanalytics.tech/health/ready',
    maxBytes: 16_384,
    kind: 'diagnostic_component',
    component: 'authentication',
  },
]);

export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const max = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < max; i += 1) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export function isValidInvocationToken(token: string | undefined): token is string {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(token);
}

export function verifyInvocationAuth(authHeader: string | null, expectedToken: string): boolean {
  if (!isValidInvocationToken(expectedToken) || typeof authHeader !== 'string') {
    return false;
  }
  return constantTimeEqual(authHeader, `Bearer ${expectedToken}`);
}

const ALLOWED_REQUEST_KEYS = new Set(['scheduledAt', 'dryRun']);

export function validateInvocationBody(body: unknown): { ok: true; scheduledAt?: string; dryRun: boolean } | { ok: false; error: string } {
  if (body === null || body === undefined) {
    return { ok: true, dryRun: false };
  }
  if (typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request payload' };
  }
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_REQUEST_KEYS.has(key)) {
      return { ok: false, error: `Unsupported field: ${key}` };
    }
  }
  let scheduledAt: string | undefined;
  if (record.scheduledAt !== undefined) {
    if (typeof record.scheduledAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(record.scheduledAt)) {
      return { ok: false, error: 'scheduledAt must be a UTC ISO timestamp' };
    }
    if (!Number.isFinite(Date.parse(record.scheduledAt))) {
      return { ok: false, error: 'scheduledAt is invalid' };
    }
    scheduledAt = record.scheduledAt;
  }
  if (record.dryRun !== undefined && typeof record.dryRun !== 'boolean') {
    return { ok: false, error: 'dryRun must be a boolean' };
  }
  return { ok: true, scheduledAt, dryRun: record.dryRun === true };
}

export function deriveIstDate(isoUtc: string): string {
  const ms = Date.parse(isoUtc);
  if (!Number.isFinite(ms)) {
    throw new Error('Invalid UTC timestamp');
  }
  // Asia/Kolkata is fixed UTC+05:30 (no DST).
  const istMs = ms + (5 * 60 + 30) * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

async function readBoundedText(response: Response, maxBytes: number): Promise<{ ok: true; text: string } | { ok: false; reason: 'oversize' | 'observer_fault' }> {
  if (!response.body) {
    return { ok: false, reason: 'observer_fault' };
  }
  const contentLength = Number(response.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    await response.body.cancel().catch(() => {});
    return { ok: false, reason: 'oversize' };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, reason: 'oversize' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: 'observer_fault' };
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder('utf-8', { fatal: false }).decode(merged) };
}

function classifyError(error: unknown): { outcome: 'failed' | 'unknown'; reasonCode: string; retryable: boolean } {
  const err = error as { name?: string; message?: string; cause?: { code?: string; message?: string } } | null;
  const name = String(err?.name ?? '');
  const msg = `${err?.message ?? ''} ${err?.cause?.code ?? ''} ${err?.cause?.message ?? ''}`.toLowerCase();

  if (name === 'TimeoutError' || name === 'AbortError' || msg.includes('timed out') || msg.includes('timeout')) {
    return { outcome: 'failed', reasonCode: 'timeout', retryable: true };
  }
  if (
    msg.includes('certificate') ||
    msg.includes('cert_') ||
    msg.includes('tls') ||
    msg.includes('ssl') ||
    msg.includes('untrusted') ||
    msg.includes('self-signed') ||
    msg.includes('altname')
  ) {
    return { outcome: 'failed', reasonCode: 'tls', retryable: true };
  }
  if (
    msg.includes('econnrefused') ||
    msg.includes('econnreset') ||
    msg.includes('enotfound') ||
    msg.includes('fetch failed') ||
    msg.includes('network') ||
    msg.includes('socket')
  ) {
    return { outcome: 'failed', reasonCode: 'connection', retryable: true };
  }
  return { outcome: 'unknown', reasonCode: 'observer_fault', retryable: false };
}

function verifyContent(target: DailyTarget, response: Response, body: string): { ok: boolean; reasonCode: string } {
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (target.kind === 'html_shell') {
    const ok =
      body.includes(`<title>${target.expectedTitle}</title>`) &&
      body.includes('<div id="root">');
    return { ok, reasonCode: ok ? 'ok' : 'content_mismatch' };
  }
  if (target.kind === 'tracker_js') {
    const mime = contentType.split(';')[0].trim();
    const ok = (mime === 'application/javascript' || mime === 'text/javascript')
      && !body.trimStart().startsWith('<') && body.includes('tracker');
    return { ok, reasonCode: ok ? 'ok' : 'content_mismatch' };
  }
  if (target.kind === 'api_health') {
    try {
      const parsed = JSON.parse(body) as { status?: unknown };
      const ok = contentType.includes('application/json') && parsed?.status === 'ok';
      return { ok, reasonCode: ok ? 'ok' : 'content_mismatch' };
    } catch {
      return { ok: false, reasonCode: 'content_mismatch' };
    }
  }
  if (target.kind === 'diagnostic_component' && target.component) {
    try {
      const parsed = JSON.parse(body) as {
        success?: unknown;
        data?: Record<string, unknown>;
        code?: unknown;
        details?: Record<string, unknown>;
      };
      const checks =
        response.status === 200 && parsed?.success === true
          ? parsed.data
          : response.status === 503 && parsed?.code === 'NOT_READY'
            ? parsed.details
            : null;
      const value = checks?.[target.component];
      if (value === 'ok') return { ok: true, reasonCode: 'ok' };
      if (value === 'failed') return { ok: false, reasonCode: 'dependency_failed' };
      return { ok: false, reasonCode: 'observer_fault' };
    } catch {
      return { ok: false, reasonCode: 'observer_fault' };
    }
  }
  return { ok: false, reasonCode: 'observer_fault' };
}

export interface ProbeOptions {
  fetcher?: typeof fetch;
  clock?: () => number;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  maxAttempts?: number;
  retryDelayMs?: number;
  diagnosticToken?: string;
}

export async function probeOnce(target: DailyTarget, options: ProbeOptions = {}): Promise<AttemptOutcome> {
  const fetcher = options.fetcher ?? fetch;
  const clock = options.clock ?? Date.now;
  const timeoutMs = options.timeoutMs ?? LIMITS.attemptTimeoutMs;
  const started = clock();
  const headers: Record<string, string> = { Accept: '*/*' };
  if (target.kind === 'diagnostic_component') {
    if (!isValidInvocationToken(options.diagnosticToken)) {
      return { outcome: 'unknown', reasonCode: 'observer_fault', httpCode: null, latencyMs: 0, retryable: false };
    }
    headers.Authorization = `Bearer ${options.diagnosticToken}`;
  }

  let response: Response;
  try {
    response = await fetcher(target.url, {
      method: 'GET',
      headers,
      redirect: 'manual',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const classified = classifyError(error);
    return {
      outcome: classified.outcome,
      reasonCode: classified.reasonCode,
      httpCode: null,
      latencyMs: Math.min(60_000, Math.max(0, clock() - started)),
      retryable: classified.retryable,
    };
  }

  const latencyMs = Math.min(60_000, Math.max(0, clock() - started));
  const status = response.status;

  if (status >= 300 && status < 400) {
    await response.body?.cancel().catch(() => {});
    return { outcome: 'failed', reasonCode: 'redirect', httpCode: status, latencyMs, retryable: true };
  }

  const allow503 = target.kind === 'diagnostic_component' && status === 503;
  if (status !== 200 && !allow503) {
    await response.body?.cancel().catch(() => {});
    return { outcome: 'failed', reasonCode: 'http_status', httpCode: status, latencyMs, retryable: true };
  }

  const body = await readBoundedText(response, target.maxBytes);
  if (!body.ok) {
    return {
      outcome: 'unknown',
      reasonCode: body.reason,
      httpCode: status,
      latencyMs: Math.min(60_000, Math.max(0, clock() - started)),
      retryable: false,
    };
  }

  const checked = verifyContent(target, response, body.text);
  if (checked.ok) {
    return { outcome: 'operational', reasonCode: 'ok', httpCode: status, latencyMs, retryable: false };
  }
  if (checked.reasonCode === 'observer_fault') {
    return { outcome: 'unknown', reasonCode: 'observer_fault', httpCode: status, latencyMs, retryable: false };
  }
  return { outcome: 'failed', reasonCode: checked.reasonCode, httpCode: status, latencyMs, retryable: true };
}

export async function probeWithRetries(target: DailyTarget, options: ProbeOptions = {}): Promise<ProbeResult> {
  const maxAttempts = Math.min(LIMITS.maxAttempts, Math.max(1, options.maxAttempts ?? LIMITS.maxAttempts));
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? LIMITS.retryDelayMs);
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const clock = options.clock ?? Date.now;

  let last: AttemptOutcome = {
    outcome: 'unknown',
    reasonCode: 'observer_fault',
    httpCode: null,
    latencyMs: 0,
    retryable: false,
  };
  let attemptCount = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    attemptCount = attempt;
    last = await probeOnce(target, options);
    if (last.outcome === 'operational' || !last.retryable || attempt === maxAttempts) {
      break;
    }
    if (retryDelayMs > 0) {
      await sleep(retryDelayMs * attempt);
    }
  }

  return {
    serviceId: target.id,
    outcome: last.outcome,
    reasonCode: last.reasonCode,
    httpCode: last.httpCode,
    latencyMs: last.latencyMs,
    attemptCount,
    observedAt: new Date(clock()).toISOString(),
  };
}

export async function probeAllTargets(
  targets: readonly DailyTarget[],
  options: ProbeOptions & { concurrency?: number; totalBudgetMs?: number } = {},
): Promise<ProbeResult[]> {
  const concurrency = Math.min(LIMITS.concurrency, Math.max(1, options.concurrency ?? LIMITS.concurrency));
  const totalBudgetMs = options.totalBudgetMs ?? LIMITS.totalBudgetMs;
  const clock = options.clock ?? Date.now;
  const deadline = clock() + totalBudgetMs;
  const results: ProbeResult[] = new Array(targets.length);
  let nextIndex = 0;

  async function worker() {
    for (;;) {
      const idx = nextIndex++;
      if (idx >= targets.length) return;
      const target = targets[idx];
      if (clock() >= deadline) {
        results[idx] = {
          serviceId: target.id,
          outcome: 'unknown',
          reasonCode: 'budget_exhausted',
          httpCode: null,
          latencyMs: null,
          attemptCount: 1,
          observedAt: new Date(clock()).toISOString(),
        };
        continue;
      }
      results[idx] = await probeWithRetries(target, options);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()));
  return results;
}
