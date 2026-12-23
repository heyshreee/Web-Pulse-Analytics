// Bounded, cached server-side reader for daily platform check history.
// Disabled by default. Never exposes DB credentials to browsers, never throws
// into the current status path, and never writes a scheduled check on refresh.

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_RESPONSE_BYTES = 262_144;
const TIMEOUT_MS = 3000;

function sanitizeService(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || raw.id === 'v2' || !Array.isArray(raw.days)) return null;
  return {
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name : raw.id,
    enrolled_date: typeof raw.enrolled_date === 'string' ? raw.enrolled_date : null,
    raw_passed: Number(raw.raw_passed ?? 0),
    raw_completed: Number(raw.raw_completed ?? 0),
    raw_rate: raw.raw_rate === null || raw.raw_rate === undefined ? null : Number(raw.raw_rate),
    adjusted_passed: Number(raw.adjusted_passed ?? 0),
    adjusted_completed: Number(raw.adjusted_completed ?? 0),
    adjusted_rate: raw.adjusted_rate === null || raw.adjusted_rate === undefined ? null : Number(raw.adjusted_rate),
    due_days: Number(raw.due_days ?? 0),
    coverage_completed: Number(raw.coverage_completed ?? 0),
    coverage_rate: raw.coverage_rate === null || raw.coverage_rate === undefined ? null : Number(raw.coverage_rate),
    gaps: Number(raw.gaps ?? 0),
    earlier_unobserved: Number(raw.earlier_unobserved ?? 0),
    days: raw.days.slice(-90).map((d) => ({
      date: String(d?.date ?? ''),
      status: String(d?.status ?? 'unobserved'),
      maintenance: d?.maintenance === true,
      observed_at: typeof d?.observed_at === 'string' ? d.observed_at : null,
      latency_ms: typeof d?.latency_ms === 'number' ? d.latency_ms : null,
      reason_code: typeof d?.reason_code === 'string' ? d.reason_code : null,
    })),
  };
}

/**
 * @param {{ origin?: string, apiKey?: string, anonKey?: string, gateway?: boolean, fetcher?: typeof fetch, clock?: () => number, ttlMs?: number }} [options]
 */
export function dailyHistoryReader({
  origin = undefined,
  apiKey = undefined,
  anonKey = undefined,
  gateway = false,
  fetcher = fetch,
  clock = Date.now,
  ttlMs = CACHE_TTL_MS,
} = {}) {
  if (!origin || !apiKey || (gateway && !anonKey)) {
    return null;
  }
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1'))
  ) {
    throw new Error('Invalid daily history origin');
  }
  url.pathname = gateway ? '/rest/v1/rpc/platform_daily_gateway' : '/rest/v1/rpc/platform_daily_history';

  let lastGood = null;
  let expiresAt = 0;
  let pending = null;

  async function load() {
    const response = await fetcher(url.toString(), {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey || apiKey,
        ...(gateway ? { 'x-wp-daily-key': apiKey } : { Authorization: `Bearer ${apiKey}` }),
      },
      body: JSON.stringify(gateway ? { p_action: 'history', p_args: {} } : { p_days: 90 }),
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
      await response.body?.cancel().catch(() => {});
      throw new Error('Daily history unavailable');
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of response.body) {
      total += chunk.length;
      if (total > MAX_RESPONSE_BYTES) {
        await response.body?.cancel().catch(() => {});
        throw new Error('Daily history response too large');
      }
      chunks.push(chunk);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!data || typeof data !== 'object' || !Array.isArray(data.services)) {
      throw new Error('Invalid daily history payload');
    }
    lastGood = {
      available: true,
      stale: false,
      enabled: data.enabled === true,
      cadence: 'daily',
      timezone: 'Asia/Kolkata',
      window_days: Number(data.window_days ?? 90),
      window_start: typeof data.window_start === 'string' ? data.window_start : null,
      window_end: typeof data.window_end === 'string' ? data.window_end : null,
      last_checked_at: typeof data.last_checked_at === 'string' ? data.last_checked_at : null,
      next_scheduled_at: typeof data.next_scheduled_at === 'string' ? data.next_scheduled_at : null,
      services: data.services.map(sanitizeService).filter(Boolean),
    };
    return lastGood;
  }

  return async () => {
    const now = clock();
    if (lastGood && now < expiresAt) return lastGood;
    if (!pending) {
      pending = load()
        .then((result) => {
          expiresAt = clock() + ttlMs;
          return result;
        })
        .catch(() => {
          expiresAt = clock() + 30_000;
          if (lastGood) {
            return { ...lastGood, available: false, stale: true };
          }
          return { available: false, stale: false, enabled: false, services: [] };
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
}
