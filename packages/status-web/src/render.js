const labels = {
  unknown: 'Status unknown',
  operational: 'Operational',
  degraded: 'Degraded performance',
  partial_outage: 'Partial outage',
  major_outage: 'Major outage',
  maintenance: 'Under maintenance',
};
const escape = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const formatted = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});
function time(iso) {
  return iso
    ? '<time datetime="' + escape(iso) + '">' + formatted.format(new Date(iso)) + ' UTC</time>'
    : 'No observations yet';
}
function logo(summary) {
  const color = /^#[a-f0-9]{6}$/i.test(summary.color) ? summary.color : '#212121';
  const mark = summary.monogram || Array.from(summary.name.trim())[0]?.toUpperCase() || 'W';
  const rgb = [1, 3, 5]
    .map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  const ink = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? 'black' : 'white';
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="9" fill="' +
    color +
    '"/><text x="20" y="26" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="' +
    (mark.length > 2 ? 14 : 18) +
    '" fill="' +
    ink +
    '">' +
    escape(mark) +
    '</text></svg>';
  return 'data:image/svg+xml,' + encodeURIComponent(svg.replace(/[\uD800-\uDFFF]/gu, '\uFFFD'));
}
function health(row) {
  const good = row.status === 'operational' && !row.stale;
  const label = row.stale && row.status === 'operational' ? 'unknown' : row.status;
  return '<span class="state' + (good ? ' good' : '') + '">' + (labels[label] || labels.unknown) + '</span>';
}
const percent = (count, total) => (total ? ((100 * count) / total).toFixed(2) + '%' : '—');
function availability(history, days) {
  const values = [];
  const today = Date.now();
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today - 86400000 * i).toISOString().slice(0, 10);
    values.push(history.find((row) => row.date === date) || { date });
  }
  const sum = (key) => values.reduce((total, row) => total + (row[key] || 0), 0);
  const bars = values
    .map(
      (row) =>
        '<i class="' + (!row.completed ? 'empty' : row.completed === row.successes ? 'full' : 'loss') + '"></i>',
    )
    .join('');
  const rows = values
    .reverse()
    .map(
      (row) =>
        '<tr><td>' +
        row.date +
        '</td><td>' +
        percent(row.successes, row.completed) +
        '</td><td>' +
        percent(row.adjusted_successes, row.adjusted_completed) +
        '</td><td>' +
        (row.missing ?? '—') +
        '</td></tr>',
    )
    .join('');
  return (
    '<div data-range="' +
    days +
    '" ' +
    (days === 90 ? '' : 'hidden') +
    '><div class="metrics"><div><small>Raw uptime</small><strong>' +
    percent(sum('successes'), sum('completed')) +
    '</strong></div><div><small>Adjusted uptime</small><strong>' +
    percent(sum('adjusted_successes'), sum('adjusted_completed')) +
    '</strong></div><div><small>Checks</small><strong>' +
    sum('completed').toLocaleString('en-US') +
    '</strong></div></div>' +
    '<div aria-hidden="true" class="strip">' +
    bars +
    '</div><div class="axis"><span>' +
    values.at(-1).date +
    '</span><span>Today · UTC</span></div>' +
    '<details><summary>Daily results</summary><p>Adjusted uptime excludes maintenance. Missing checks and unobserved days do not count as success or failure.</p><table><thead><tr><th>Date (UTC)</th><th>Raw</th><th>Adjusted</th><th>Missing</th></tr></thead><tbody>' +
    rows +
    '</tbody></table></details></div>'
  );
}
function next(key, group) {
  return group.next_cursor
    ? '<a tabindex="0" class="more" href="?' + key + '=' + escape(group.next_cursor) + '#' + key + '">More ' + key + ' →</a>'
    : '';
}
function event(row, components) {
  const affected = components.items
    .filter((c) => row.component_ids.includes(c.id))
    .map((c) => escape(c.name))
    .join(', ');
  const details = row.state
    ? '<p class="tag">' + escape(row.state) + ' · ' + escape(labels[row.severity] || row.severity) + '</p>'
    : '';
  const updates = (row.updates || [])
    .map(
      (update) => '<div class="update">' + time(update.created_at) + '<p>' + escape(update.message) + '</p></div>',
    )
    .join('');
  const end = row.ends_at || row.resolved_at;
  return (
    '<article>' +
    details +
    '<h3>' +
    escape(row.title) +
    '</h3><p>' +
    affected +
    '</p>' +
    time(row.started_at || row.starts_at) +
    (end ? ' – ' + time(end) : '') +
    updates +
    '</article>'
  );
}
export function render(
  { summary, components, history, incidents, maintenance, subscriptions = false },
  canonical,
  platform = false,
) {
  const name = escape(summary.name);
  const image = platform ? '/mark.png' : logo(summary);
  const current = incidents.items.filter((r) => !r.resolved_at);
  const past = incidents.items.filter((r) => r.resolved_at);
  const entries = (items) => items.map((row) => event(row, components)).join('');
  const reports = summary.snapshotOnly ? '' : `<section id="history"><div class="row"><h2>Uptime</h2><select aria-label="History range" id="days"><option value="30">30 days</option><option value="60">60 days</option><option selected value="90">90 days</option></select></div>
${[30, 60, 90].map((days) => availability(history, days)).join('')}
<div class="legend"><span>Available</span><span>Failures</span><span>No data</span></div></section>
<section id="incidents"><h2>Incident history</h2>${entries(past) || '<p>No resolved incidents in this period.</p>'}${next('incidents', incidents)}</section>
<section id="maintenance"><h2>Maintenance</h2>${entries(maintenance.items) || '<p>No published maintenance windows.</p>'}${next('maintenance', maintenance)}</section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name} · Service status</title><meta name="description" content="Current service health, uptime, maintenance and incident history for ${name}.">
<meta property="og:title" content="${name} · Service status"><link rel="canonical" href="${escape(canonical)}">
<link rel="icon" href="${image}"><link rel="stylesheet" href="/style.css"><script defer src="/browser.js"></script></head>
${platform ? platformPage(summary, components, entries(current), reports) : `<body><a tabindex="0" class="skip" href="#content">Skip to status</a><header><img width="40" height="40" alt="" src="${image}"><strong>${name}</strong><button id="theme" type="button">Theme</button></header>
<main id="content"><section class="hero"><small>Service status</small><h1>${health(summary)}</h1>
${summary.stale ? '<p role="status">Stale observations · Current health is unconfirmed.</p>' : ''}
<p>${summary.last_observation_at ? 'Last observed ' : ''}${time(summary.last_observation_at)}</p>
${summary.snapshotOnly ? '' : '<nav><a tabindex="0" href="#components">Services</a><a tabindex="0" href="#history">Uptime</a><a tabindex="0" href="#incidents">Incidents</a><a tabindex="0" href="#maintenance">Maintenance</a></nav>'}</section>
${subscriptions ? '<details class="signup"><summary>Subscribe to updates</summary><form id="subscription" data-slug="' + escape(summary.slug) + '"><label>Email address <input required maxlength="254" type="email" name="email" autocomplete="email"></label><p>Receive incident openings and recoveries after confirming by email. Unsubscribe at any time.</p><label><input type="checkbox" name="updates" checked> Progress updates and incident reviews</label><label><input type="checkbox" name="maintenance" checked> Maintenance announcements</label><button>Email me a confirmation link</button><p role="status"></p></form><script defer src="/consent.js"></script></details>' : ''}
${current.length ? '<section><h2>Active incidents</h2>' + entries(current) + '</section>' : ''}
<section id="components"><h2>Services</h2>${components.items.map((c) => '<div class="service"><div><h3>' + escape(c.name) + '</h3><p>' + (c.stale ? 'Stale · ' : '') + time(c.last_observation_at) + '</p></div>' + health(c) + '</div>').join('') || '<p>No public services yet.</p>'}${next('components', components)}
${summary.coverage ? '<p>' + escape(summary.coverage) + '</p>' : ''}</section>
${reports}</main>
<footer>Powered by WebPulse Status <a tabindex="0" href="#content">Back to top ↑</a></footer></body>`}</html>`;
}

const services = new Map([
  ['marketing', ['www.webpulseanalytics.tech', 'M2 12h20M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M12 2q-9 10 0 20 9-10 0-20']],
  ['v1', ['app.webpulseanalytics.tech', 'M3 3h18v18H3zM3 8h18M9 8v13']],
  ['v2', ['beta.webpulseanalytics.tech', 'M9 3h6M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8']],
  ['api', ['api.webpulseanalytics.tech/health', 'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16']],
]);
function symbol(path) {
  return `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}
function indicator(row, headline = false) {
  const state = row.stale && row.status === 'operational' ? 'unknown' : row.status;
  const ok = state === 'operational';
  const tone = ok ? 'healthy' : ['major_outage', 'partial_outage'].includes(state) ? 'outage'
    : state === 'degraded' ? 'warning' : 'neutral';
  const icon = ok ? 'M5 12l5 5 9-10' : state === 'maintenance' ? 'M5 12h14' : 'M12 5v9m0 4v1';
  const title = ok && headline ? (row.snapshotOnly ? 'All checked services operational' : 'All systems operational')
    : labels[state] || labels.unknown;
  const tag = headline ? 'h1' : 'span';
  return `<${tag} class="indicator ${tone}">${symbol(icon)}${title}</${tag}>`;
}

function platformPage(summary, components, active, reports) {
  const home = 'https://www.webpulseanalytics.tech';
  const cards = components.items.map((item) => {
    const [host, icon] = summary.snapshotOnly && services.get(item.id) || [];
    return `<li><div class="component-title">${icon ? symbol(icon) : ''}<h3>${escape(item.name)}</h3>
      ${indicator(item)}</div>${host ? `<p>${host}</p>` : time(item.last_observation_at)}</li>`;
  }).join('');
  return `<body class="platform">
    <a class="skip" href="#content">Skip to status</a>
    <header>
      <nav aria-label="Resources"><a href="${home}/help">Help</a><a href="${home}/community">Community</a></nav>
      <a class="brand" href="/" aria-label="WebPulse Status"><img width="34" height="34" alt="" src="/mark.png">WebPulse Status</a>
      <nav aria-label="Site"><a href="${home}/">WebPulse ↗</a><button id="theme" type="button">Theme</button></nav>
    </header>
    <div class="network" aria-hidden="true"></div>
    <main id="content">
      <div class="summary">${indicator(summary, true)}
        <p>${summary.last_observation_at ? 'Last checked ' : ''}${time(summary.last_observation_at)}</p>
      </div>
      ${summary.stale ? '<p role="status">Stale observations · Current health is unconfirmed.</p>' : ''}
      ${active ? '<section><h2>Active incidents</h2>' + active + '</section>' : ''}
      <section id="components">
        <div class="row"><h2>Current status</h2>
        ${reports ? '<a href="#incidents">Incident history ↓</a>' : '<a href="/api/v1/platform/status">Status API ↗</a>'}</div>
        ${cards ? '<ul class="systems">' + cards + '</ul>' : '<p>No public services yet.</p>'}
        ${summary.coverage ? '<p class="coverage">' + escape(summary.coverage) + '</p>' : ''}
      </section>
      ${reports}
    </main>
    <footer><a href="${home}/">WebPulse Analytics</a><a href="mailto:support@webpulseanalytics.tech">Contact support</a><a href="#content">Back to top ↑</a></footer>
  </body>`;
}
