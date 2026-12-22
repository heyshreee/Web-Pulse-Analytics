import { createPublicKey, verify } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';

const priority = ['major_outage', 'partial_outage', 'degraded', 'maintenance', 'unknown', 'operational'];
function project(state, now) {
  const { revision, observedAt, override, components, history, incidents, maintenance } = state;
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
export function platformReader(file, publicKey) {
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
  let version = '';
  return (now = Date.now()) => {
    try {
      const stat = statSync(file, { bigint: true });
      const next = [stat.ino, stat.mtimeNs, stat.size].join('-');
      if (next !== version && stat.size <= 1048576n) {
        const { value, signature } = JSON.parse(readFileSync(file, 'utf8'));
        if (verify(null, Buffer.from(value), key, Buffer.from(signature, 'base64'))) {
          const candidate = JSON.parse(value);
          if (
            Number.isSafeInteger(candidate.revision) &&
            candidate.revision > verified.revision &&
            candidate.observedAt >= verified.observedAt &&
            candidate.observedAt <= now + 5000
          ) {
            verified = candidate;
            version = next;
          }
        }
      }
    } catch {
      /* Missing or incomplete snapshot. Keep the last verified revision. */
    }
    return project(verified, now);
  };
}
