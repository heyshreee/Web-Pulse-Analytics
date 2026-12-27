export const operationalLabel = 'All systems operational';

const labels = new Map([
  ['operational', operationalLabel],
  ['degraded', 'Degraded performance'],
  ['maintenance', 'Maintenance'],
  ['partial_outage', 'Partial outage'],
  ['major_outage', 'Major outage'],
]);

export function platformLabel(result, now = Date.now()) {
  const summary = result?.data?.summary;
  if (result?.success !== true || !summary) return null;
  const age = now - Date.parse(summary.last_observation_at);
  if (!Number.isFinite(age) || age < -60000 || age > 300000) return null;
  return labels.get(summary.status) ?? null;
}
