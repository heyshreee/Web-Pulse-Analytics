import { createPublicKey, verify } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';

const priority = ['major_outage', 'partial_outage', 'degraded', 'maintenance', 'unknown', 'operational'];
// Project older signed snapshots without changing the underlying incident history.
function activeEvents(events) {
  return events.flatMap((event) => {
    const component_ids = event.component_ids.filter((id) => id !== 'v2');
    return component_ids.length ? [{ ...event, component_ids }] : [];
  });
}

function project(state, now) {
  const { revision, observedAt, override, history } = state;
  const components = state.components.filter((item) => item.id !== 'v2');
  const incidents = activeEvents(state.incidents);
  const maintenance = activeEvents(state.maintenance);
  const last_observation_at = observedAt ? new Date(observedAt).toISOString() : null;
  const stale = Boolean(observedAt && (now - observedAt >= 180000 || observedAt > now + 5000));
  const active = maintenance.filter((m) => Date.parse(m.starts_at) <= now && now < Date.parse(m.ends_at));
  const manual = incidents.filter((i) => !i.resolved_at && !i.automatic);
  const items = components.map(({ id, name, status }) => {
    if (stale || !observedAt) status = 'unknown';
    if (active.some((m) => m.component_ids.includes(id)) && ['operational', 'unknown'].includes(status))
      status = 'maintenance';
    for (const incident of manual) {
      if (incident.component_ids.includes(id) && priority.indexOf(incident.severity) < priority.indexOf(status))
        status = incident.severity;
    }
    return { id, name, status, stale, last_observation_at };
  });
  const states = [
    ...items.map((c) => c.status),
    ...manual.map((i) => i.severity),
  ];
  const status =
    override && now < override.until ? override.status : priority.find((s) => states.includes(s)) || 'unknown';
  return {
    revision: Math.max(0, revision),
    summary: {
      name: 'WebPulse',
      monogram: 'WP',
      last_observation_at,
      stale,
      status,
      coverage:
        'Ingestion checks cover validation and an isolated test write. Customer event storage is unverified. Billing checks cover configuration and handler readiness only. Payments are never initiated.',
    },
    components: { items },
    history,
    incidents: { items: incidents },
    maintenance: { items: maintenance },
  };
}

// Trust only the independently provisioned signing key. A failed refresh never
// advances time or clears a previously verified outage.
function publication(publicKey) {
  const key = createPublicKey(publicKey);
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Invalid publication key');
  let verified = {
    revision: -1,
    observedAt: 0,
    override: null,
    components: [],
    history: [],
    incidents: [],
    maintenance: [],
  };
  return {
    accept(raw, now) {
      const { value, signature } = JSON.parse(raw);
      if (typeof value !== 'string' || typeof signature !== 'string' ||
          !verify(null, Buffer.from(value), key, Buffer.from(signature, 'base64'))) return false;
      const candidate = JSON.parse(value);
      if (Number.isSafeInteger(candidate.revision) && candidate.revision > verified.revision &&
          Number.isSafeInteger(candidate.observedAt) && candidate.observedAt >= verified.observedAt &&
          candidate.observedAt <= now + 5000) {
        project(candidate, now);
        verified = candidate;
        return true;
      }
      return false;
    },
    read: (now) => project(verified, now),
  };
}

export function platformReader(file, publicKey) {
  const feed = publication(publicKey);
  let version = '';
  return (now = Date.now()) => {
    try {
      const stat = statSync(file, { bigint: true });
      const next = [stat.ino, stat.mtimeNs, stat.size].join('-');
      if (next !== version && stat.size <= 1048576n) {
        if (feed.accept(readFileSync(file, 'utf8'), now)) version = next;
      }
    } catch {
      /* Missing or incomplete snapshot. Keep the last verified revision. */
    }
    return feed.read(now);
  };
}

export function hostedReader(origin, publicKey, fetcher = fetch, clock = Date.now) {
  if (typeof publicKey !== 'string' || !publicKey.startsWith('-----BEGIN PUBLIC KEY-----'))
    throw Error('Expected a public verification key');
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin) throw Error('Invalid publication origin');
  url.pathname = '/snapshot.json';
  const feed = publication(publicKey);
  let refreshAt = 0;
  let pending;
  async function refresh() {
    const response = await fetcher(url, {
      credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(3000),
    });
    if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0] !== 'application/json') {
      await response.body?.cancel();
      return;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 1048576) return;
      chunks.push(chunk);
    }
    feed.accept(Buffer.concat(chunks).toString(), clock());
  }
  return async () => {
    if (clock() >= refreshAt && !pending) {
      pending = refresh().catch(() => {
        // Keep the last verified revision. Never substitute an on-demand success.
      }).finally(() => {
        refreshAt = clock() + 10000;
        pending = undefined;
      });
    }
    await pending;
    return feed.read(clock());
  };
}
