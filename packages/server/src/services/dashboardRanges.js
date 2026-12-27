const minute = 60000;
const hour = 60 * minute;
const day = 24 * hour;
const windows = { realtime: [30, minute], '24h': [24, hour], '7d': [7, day], '30d': [30, day] };
const time = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function increment(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

function ranked(map, limit) {
  return Array.from(map, ([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value).slice(0, limit);
}

// Bin raw timestamps once per window. Coarse daily totals cannot recover
// hourly traffic or distinct session counts across bucket boundaries.
export function createRanges(now, offsetMinutes = 0) {
  const ranges = Object.entries(windows).map(([key, [length, step]]) => {
    // Align intraday buckets before counting, including fractional-hour zones.
    // Daily rollups retain their existing UTC calendar boundaries.
    const shift = step === day ? 0 : offsetMinutes * minute;
    const start = Math.floor((now + shift) / step) * step - shift - (length - 1) * step;
    const buckets = Array.from({ length }, (_, index) => {
      const at = start + index * step;
      return {
        name: (step === day ? date : time).format(at + shift),
        fullDate: new Date(at).toISOString(),
        views: 0, visitors: new Set(), sessions: new Set(),
      };
    });
    return { key, step, start, buckets, sessions: new Set(), sources: new Map(), countries: new Map(),
      viewsTotal: 0, customEvents: 0, sharedEvents: 0 };
  });

  function each(timestamp, visit) {
    const at = Date.parse(timestamp);
    if (!Number.isFinite(at) || at > now) return;
    for (const range of ranges) {
      if (at >= range.start) visit(range, range.buckets[Math.floor((at - range.start) / range.step)]);
    }
  }

  return {
    since: new Date(ranges.at(-1).start).toISOString(),
    view(row) {
      each(row.created_at, (r, bucket) => {
        r.viewsTotal++;
        bucket.views++;
        if (row.visitor_id) bucket.visitors.add(row.visitor_id);
        const session = row.session_id || row.visitor_id;
        if (session) {
          bucket.sessions.add(session);
          r.sessions.add(session);
        }
      });
    },
    event(row) {
      each(row.occurred_at, r => r.customEvents++);
    },
    shared(row) {
      each(row.occurred_at || row.created_at, r => r.sharedEvents++);
    },
    visitor(row) {
      const source = URL.canParse(row.referrer) ? new URL(row.referrer).hostname : 'Direct';
      each(row.last_seen, r => {
        increment(r.sources, source || 'Direct');
        if (row.country && row.country !== 'Unknown') increment(r.countries, row.country);
      });
    },
    finish(activity, organization) {
      return Object.fromEntries(ranges.map(r => [r.key, {
        range: r.key,
        start: new Date(r.start).toISOString(),
        viewsTotal: r.viewsTotal,
        eventsCount: r.viewsTotal + r.customEvents,
        sessions: r.sessions.size,
        ...(organization ? { organizationEvents: r.viewsTotal + r.customEvents + r.sharedEvents } : {}),
        trafficData: r.buckets.map(({ name, fullDate, views, visitors, sessions }) =>
          ({ name, fullDate, views, visitors: visitors.size, sessions: sessions.size })),
        sourceData: ranked(r.sources, 5),
        countryStats: ranked(r.countries, 10).map(({ name, value }) => ({ name, visitors: value })),
        liveActivity: activity.filter(a => Date.parse(a.timestamp) >= r.start && Date.parse(a.timestamp) <= now),
      }]));
    },
  };
}
