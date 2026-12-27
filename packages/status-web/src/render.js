import pkg from '../package.json' with { type: 'json' };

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
  daily = null,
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
${platform ? platformPage(summary, components, entries(current), reports, daily) : `<body><a tabindex="0" class="skip" href="#content">Skip to status</a><header><img width="40" height="40" alt="" src="${image}"><strong>${name}</strong><button id="theme" type="button">Theme</button></header>
<main id="content"><section class="hero"><small>Service status</small><h1>${health(summary)}</h1>
${summary.stale ? '<p role="status">Stale observations · Current health is unconfirmed.</p>' : ''}
<p>${summary.last_observation_at ? 'Last observed ' : ''}${time(summary.last_observation_at)}</p>
${summary.snapshotOnly ? '' : '<nav><a tabindex="0" href="#components">Services</a><a tabindex="0" href="#history">Uptime</a><a tabindex="0" href="#incidents">Incidents</a><a tabindex="0" href="#maintenance">Maintenance</a></nav>'}</section>
${subscriptions ? '<details class="signup"><summary>Subscribe to updates</summary><form id="subscription" data-slug="' + escape(summary.slug) + '"><label>Email address <input required maxlength="254" type="email" name="email" autocomplete="email"></label><p>Receive incident openings and recoveries after confirming by email. Unsubscribe at any time.</p><label><input type="checkbox" name="updates" checked> Progress updates and incident reviews</label><label><input type="checkbox" name="maintenance" checked> Maintenance announcements</label><button>Email me a confirmation link</button><p role="status"></p></form><script defer src="/consent.js"></script></details>' : ''}
${current.length ? '<section><h2>Active incidents</h2>' + entries(current) + '</section>' : ''}
<section id="components"><h2>Services</h2>${components.items.map((c) => '<div class="service"><div><h3>' + escape(c.name) + '</h3><p>' + (c.stale ? 'Stale · ' : '') + time(c.last_observation_at) + '</p></div>' + health(c) + '</div>').join('') || '<p>No public services yet.</p>'}${next('components', components)}
${summary.coverage ? '<p>' + escape(summary.coverage) + '</p>' : ''}</section>
${reports}</main>
<footer>Powered by WebPulse Status v${pkg.version} <a tabindex="0" href="#content">Back to top ↑</a></footer></body>`}</html>`;
}

const services = new Map([
  ['marketing', ['www.webpulseanalytics.tech', 'M2 12h20M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M12 2q-9 10 0 20 9-10 0-20']],
  ['v1', ['app.webpulseanalytics.tech', 'M3 3h18v18H3zM3 8h18M9 8v13']],
  ['api', ['api.webpulseanalytics.tech/health', 'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16']],
  ['cdn', ['cdn.webpulseanalytics.tech/tracker.js', 'M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2']],
  ['docs', ['www.docs.webpulseanalytics.tech', 'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 8h8M8 12h8M8 16h5']],
]);
const istFormatted = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});
function istTime(iso) {
  return iso
    ? '<time datetime="' + escape(iso) + '">' + istFormatted.format(new Date(iso)) + ' IST</time>'
    : '—';
}
const dailyLabels = {
  operational: 'Passed',
  failed: 'Failed',
  maintenance: 'Maintenance',
  unknown: 'Unknown (observer fault)',
  overdue: 'Overdue (past 00:30 IST)',
  missing: 'Missing sample',
  pending: 'Pending midnight run',
  unobserved: 'Not enrolled yet',
};
const safeRate = (val) => (val === null || val === undefined || Number.isNaN(Number(val)) ? '—' : Number(val).toFixed(2) + '%');
function dailyHistorySection(daily) {
  if (!daily) return '';
  const banner = !daily.available
    ? `<p role="status" class="daily-notice">${daily.stale ? 'Stale daily history · Showing the last saved daily records.' : 'Daily history unavailable · Current status above remains usable.'}</p>`
    : '';
  const cards = (daily.services || []).map((svc) => {
    const days = Array.isArray(svc.days) ? svc.days.slice(-90) : [];
    const bars = days.map((d) => {
      const status = Object.hasOwn(dailyLabels, d.status) ? d.status : 'unobserved';
      const note = d.maintenance ? ' · Maintenance' : '';
      const lat = typeof d.latency_ms === 'number' ? ` · ${d.latency_ms} ms` : '';
      const detail = `${d.date} IST · ${dailyLabels[status]}${note}${lat}`;
      return `<button type="button" class="day-bar ${status}${d.maintenance ? ' maint' : ''}" data-detail="${escape(detail)}" aria-label="${escape(svc.name + ' ' + detail)}"></button>`;
    }).join('');
    const passText = svc.raw_completed ? `${svc.raw_passed}/${svc.raw_completed} passed (${safeRate(svc.raw_rate)})` : '—';
    const adjText = svc.adjusted_completed !== svc.raw_completed
      ? ` · Adjusted ${svc.adjusted_passed}/${svc.adjusted_completed} (${safeRate(svc.adjusted_rate)})`
      : '';
    const covText = svc.due_days ? `${svc.coverage_completed}/${svc.due_days} due (${safeRate(svc.coverage_rate)})` : '—';
    const oldest = days[0]?.date || '—';
    const newest = days.at(-1)?.date || '—';
    return `<article class="daily-service" data-daily-service="${escape(svc.id)}">
      <div class="row"><h3>${escape(svc.name)}</h3><span class="daily-summary">${escape(passText + adjText)}</span></div>
      <div class="daily-meta"><span>Coverage ${escape(covText)}</span><span>${svc.gaps} gap${svc.gaps === 1 ? '' : 's'}</span><span>${svc.earlier_unobserved} earlier unobserved</span></div>
      <div class="daily-strip" role="group" aria-label="${escape(svc.name)} 90-day daily checks">${bars}</div>
      <div class="axis"><span>${escape(oldest)}</span><span>${escape(newest)} · IST</span></div>
      <output class="day-detail" aria-live="polite">Select or focus a day bar to inspect its daily check result.</output>
    </article>`;
  }).join('');
  return `<section id="daily-history" aria-labelledby="daily-history-heading">
    <div class="row"><h2 id="daily-history-heading">90-day daily checks</h2>
      <span class="daily-meta">Last checked ${istTime(daily.last_checked_at)} · Next scheduled ${istTime(daily.next_scheduled_at)}</span>
    </div>
    <p class="coverage">Checked once daily at 00:00 IST (Asia/Kolkata). Outages between checks may be missed; daily samples do not measure elapsed uptime or downtime.</p>
    ${banner}
    ${cards || '<p>No daily check history recorded yet.</p>'}
    <div class="daily-legend" aria-label="Chart legend">
      <span class="sw operational">Passed</span>
      <span class="sw failed">Failed</span>
      <span class="sw maintenance">Maintenance</span>
      <span class="sw missing">Missing / Overdue</span>
      <span class="sw unknown">Unknown</span>
      <span class="sw unobserved">Not enrolled / Pending</span>
    </div>
  </section>`;
}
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

function platformPage(summary, components, active, reports, daily = null) {
  const home = 'https://www.webpulseanalytics.tech';
  const cards = components.items.map((item) => {
    const [host, icon] = summary.snapshotOnly && services.get(item.id) || [];
    return `<li><div class="component-title">${icon ? symbol(icon) : ''}<h3>${escape(item.name)}</h3>
      ${indicator(item)}</div>${host ? `<p>${host}</p>` : time(item.last_observation_at)}</li>`;
  }).join('');
  return `<body class="platform">
    <a class="skip" href="#content">Skip to status</a>
    <header>
      <a class="brand" href="${home}/" aria-label="WebPulse Analytics"><img width="32" height="32" alt="" src="/mark.png"></a>
      <nav aria-label="Status navigation">
        <a href="#components">Services</a>
        ${daily ? '<a href="#daily-history">History</a>' : ''}
        <a href="${home}/help">Help</a>
        <a href="${home}/community">Community</a>
      </nav>
      <button id="theme" type="button">Theme</button>
    </header>
    <main id="content">
      <div class="summary">
        <div class="signal" aria-hidden="true"></div>
        <div class="status-name">WebPulse Status</div>
        ${indicator(summary, true)}
        <p>${summary.last_observation_at ? 'Last checked ' : ''}${time(summary.last_observation_at)}</p>
        ${summary.stale ? '<p role="status">Stale observations · Current health is unconfirmed.</p>' : ''}
        <a class="jump" href="${active ? '#active' : '#components'}">${active ? 'Active incidents' : 'View services'} ↓</a>
      </div>
      ${active ? '<section id="active"><h2>Active incidents</h2>' + active + '</section>' : ''}
      <section id="components">
        <div class="row"><h2>Current status</h2>
        ${reports ? '<a href="#incidents">Incident history ↓</a>' : '<a href="/api/v1/platform/status">Status API ↗</a>'}</div>
        ${cards ? '<ul class="systems">' + cards + '</ul>' : '<p>No public services yet.</p>'}
        ${summary.coverage ? '<p class="coverage">' + escape(summary.coverage) + '</p>' : ''}
      </section>
      ${dailyHistorySection(daily)}
      ${reports}
    </main>
    <footer><a href="${home}/">WebPulse Analytics v${pkg.version}</a><a href="mailto:support@webpulseanalytics.tech">Contact support</a><a href="#content">Back to top ↑</a></footer>
  </body>`;
}
