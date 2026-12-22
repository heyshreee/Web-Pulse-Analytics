import { DatabaseSync } from 'node:sqlite';
import { credential, origin, request } from './transport.js';

const shells = {
  marketing: 'WebPulse Analytics - Understand your traffic, not your users',
  v1: 'WebPulse — Real-time web analytics',
  v2: 'WebPulse (Beta) — Real-time web analytics',
};
export const names = {
  marketing: 'Website',
  v1: 'Dashboard',
  v2: 'Beta dashboard',
  api: 'API',
  authentication: 'Authentication',
  ingestion: 'Ingestion',
  database: 'Database',
  billing: 'Billing',
};

// A rolling receipt for the fixed synthetic event, in a dedicated local store.
// No real tracker, project lookup, usage counter or analytics write participates.
function receipt(file, now) {
  let db;
  try {
    if (!file || file === ':memory:') return false;
    db = new DatabaseSync(file);
    db.exec(
      'CREATE TABLE IF NOT EXISTS synthetic_probe (id INTEGER PRIMARY KEY CHECK(id=1), observed_at INTEGER NOT NULL)',
    );
    db.prepare('INSERT OR REPLACE INTO synthetic_probe VALUES (1,?)').run(now);
    return db.prepare('SELECT observed_at FROM synthetic_probe WHERE id=1').get().observed_at === now;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

async function shell(url, title) {
  try {
    const { status, value } = await request(url, { html: true });
    return status === 200 && value?.includes('<title>' + title + '</title>') && value.includes('<div id="root">')
      ? 'operational'
      : 'partial_outage';
  } catch {
    return 'partial_outage';
  }
}

async function diagnostics(api, token, sink) {
  const [live, ready] = await Promise.all(
    ['/health/live', '/health/ready'].map((path) => request(api + path, { token }).catch(() => null)),
  );
  const up = live?.status === 200 && live.value?.success === true && live.value.data?.live === true;
  const checks =
    ready?.status === 200 && ready.value?.success === true
      ? ready.value.data
      : ready?.status === 503 && ready.value?.code === 'NOT_READY'
        ? ready.value.details
        : null;
  const dependency = (key) =>
    checks?.[key] === 'ok' ? 'operational' : checks?.[key] === 'failed' ? 'partial_outage' : 'unknown';
  const unavailable = !live || live.status >= 500;
  return {
    api: up
      ? checks
        ? ready.status === 200
          ? 'operational'
          : 'degraded'
        : 'unknown'
      : unavailable
        ? 'major_outage'
        : 'unknown',
    authentication: dependency('authentication'),
    database: dependency('database'),
    billing: dependency('billing'),
    ingestion: checks?.ingestion === 'ok' && !receipt(sink, Date.now()) ? 'unknown' : dependency('ingestion'),
  };
}

export async function observe({ marketing, v1, v2, api, token, sink }) {
  const targets = [marketing, v1, v2, api].map(origin);
  if (new Set(targets).size !== 4) throw Error('Expected four distinct platform origins');
  credential(token);
  const observedAt = Date.now();
  const [website, dashboard, beta, services] = await Promise.all([
    shell(marketing, shells.marketing),
    shell(v1, shells.v1),
    shell(v2, shells.v2),
    diagnostics(api, token, sink),
  ]);
  return { observedAt, checks: { marketing: website, v1: dashboard, v2: beta, ...services } };
}
