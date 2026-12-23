// Read-only coverage for the public Functions deployment. No private diagnostics,
// customer traffic, provider credentials, or journal writes on this path.
const targets = [
  ['marketing', 'Website', 'https://www.webpulseanalytics.tech/', 'WebPulse Analytics - Understand your traffic, not your users'],
  ['v1', 'Dashboard', 'https://app.webpulseanalytics.tech/', 'WebPulse — Real-time web analytics'],
  ['v2', 'Beta dashboard', 'https://beta.webpulseanalytics.tech/', 'WebPulse (Beta) — Real-time web analytics'],
  ['api', 'API health endpoint', 'https://api.webpulseanalytics.tech/health'],
  ['cdn', 'Tracker CDN', 'https://cdn.webpulseanalytics.tech/tracker.js'],
];

async function check(fetcher, id, url, title) {
  try {
    const response = await fetcher(url, {
      redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(4500),
    });
    if (response.status !== 200 || !response.body) {
      await response.body?.cancel();
      return 'partial_outage';
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 65536) return 'unknown';
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks).toString();
    if (id === 'cdn') {
      const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      const ok = (mime === 'application/javascript' || mime === 'text/javascript')
        && !body.trimStart().startsWith('<') && body.includes('tracker');
      return ok ? 'operational' : 'partial_outage';
    }
    const ok = title
      ? body.includes('<title>' + title + '</title>') && body.includes('<div id="root">')
      : JSON.parse(body).status === 'ok';
    return ok ? 'operational' : 'partial_outage';
  } catch {
    return 'unknown';
  }
}

export function publicChecks(fetcher = fetch, clock = Date.now) {
  let expires = 0;
  let pending;
  return () => {
    const now = clock();
    if (pending && now < expires) return pending;
    expires = now + 60000;
    const last_observation_at = new Date(now).toISOString();
    pending = Promise.all(targets.map(async ([id, name, url, title]) => ({
      id, name, status: await check(fetcher, id, url, title), last_observation_at,
    }))).then((items) => {
      const status = ['partial_outage', 'unknown', 'operational'].find((s) => items.some((i) => i.status === s));
      return {
        revision: now,
        summary: {
          name: 'WebPulse', monogram: 'WP', status, last_observation_at, snapshotOnly: true,
          coverage: 'On-demand checks cover public pages, API liveness and tracker script delivery. Sign-in, data processing, database and billing health are unverified. Historical uptime and incident reporting are unavailable on this feed.',
        },
        components: { items }, history: [], incidents: { items: [] }, maintenance: { items: [] },
      };
    });
    return pending;
  };
}
