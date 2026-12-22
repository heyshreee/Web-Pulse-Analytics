// Pure wire conversions shared by the two independently rendered managers.
const numeric = new Set([
  'position',
  'intervalSeconds',
  'timeoutMs',
  'expectedCode',
  'failureThreshold',
  'recoveryThreshold',
]);
export function statusFields(entries) {
  const result = {};
  for (const [key, input] of entries) {
    const value = String(input).trim();
    if (key === 'componentIds') (result.componentIds ??= []).push(value);
    else if (key === 'visible') result.visible = value === 'true';
    else if (numeric.has(key)) result[key] = Number(value);
    else if (key === 'monogram') result.monogram = value.toUpperCase();
    else if (key === 'startsAt' || key === 'endsAt') result[key] = new Date(value + 'Z').toISOString();
    else if (value || !['message', 'internalNote'].includes(key)) result[key] = value;
  }
  return result;
}

export function statusLink(origin, slug) {
  if (!origin || !URL.canParse(origin)) return null;
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)))
  )
    return null;
  return url.origin + '/p/' + encodeURIComponent(slug);
}
export function nextIncidentState(state) {
  return { investigating: 'identified', identified: 'monitoring', monitoring: 'resolved' }[state] ?? null;
}
