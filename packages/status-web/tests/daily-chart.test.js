import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from '../src/render.js';

function make90Days(overrides = {}) {
  const days = [];
  const start = Date.parse('2026-10-15T00:00:00Z');
  for (let i = 0; i < 90; i += 1) {
    const date = new Date(start + i * 86400000).toISOString().slice(0, 10);
    days.push({
      date,
      status: overrides[i] ?? (i < 78 ? 'unobserved' : 'operational'),
      maintenance: false,
      observed_at: i < 78 ? null : `${date}T00:00:05+05:30`,
      latency_ms: i < 78 ? null : 92,
      reason_code: i < 78 ? null : 'ok',
    });
  }
  return days;
}

test('90-day daily chart renders accessible bars, exact metrics, IST timestamps and cadence notice', () => {
  const days = make90Days({ 81: 'missing', 83: 'failed', 85: 'missing' });
  const daily = {
    available: true,
    stale: false,
    enabled: true,
    last_checked_at: '2027-01-11T18:30:05Z',
    next_scheduled_at: '2027-01-12T18:30:00Z',
    services: [
      {
        id: 'api',
        name: 'API health endpoint',
        raw_passed: 9,
        raw_completed: 10,
        raw_rate: 90,
        adjusted_passed: 9,
        adjusted_completed: 10,
        adjusted_rate: 90,
        due_days: 12,
        coverage_completed: 10,
        coverage_rate: 83.33,
        gaps: 2,
        earlier_unobserved: 78,
        days,
      },
    ],
  };

  const html = render(
    {
      summary: { name: 'WebPulse', status: 'operational', snapshotOnly: true, last_observation_at: '2027-01-11T18:30:05Z' },
      components: { items: [{ id: 'api', name: 'API health endpoint', status: 'operational' }] },
      incidents: { items: [] },
      maintenance: { items: [] },
      history: [],
    },
    'https://status.webpulseanalytics.tech/',
    true,
    daily,
  );

  assert.match(html, /href="#daily-history">History<\/a>[\s\S]*id="daily-history"/);
  // Exactly 90 interactive keyboard/touch/pointer day bars, oldest first
  const bars = html.match(/class="day-bar /g) || [];
  assert.equal(bars.length, 90);
  assert.match(html, /2026-10-15[\s\S]*2027-01-12 · IST/);
  assert.match(html, /9\/10 passed \(90\.00%\)/);
  assert.match(html, /Coverage 10\/12 due \(83\.33%\)/);
  assert.match(html, /2 gaps/);
  assert.match(html, /78 earlier unobserved/);
  assert.match(html, /Checked once daily at 00:00 IST/);
  assert.match(html, /do not measure elapsed uptime or downtime/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /aria-label="API health endpoint 2027-01-12 IST · Passed/);
});

test('first-day zero-denominator shows em dash and unavailable daily history preserves signed outage', () => {
  const days = make90Days(Object.fromEntries(Array.from({ length: 90 }, (_, i) => [i, i === 89 ? 'pending' : 'unobserved'])));
  const html = render(
    {
      summary: { name: 'WebPulse', status: 'major_outage', last_observation_at: '2027-01-11T18:30:00Z' },
      components: { items: [{ id: 'api', name: 'API', status: 'major_outage' }] },
      incidents: { items: [{ component_ids: ['api'], title: 'Signed Outage Active', started_at: '2027-01-11T18:30:00Z' }] },
      maintenance: { items: [] },
      history: [],
    },
    'https://status.webpulseanalytics.tech/',
    true,
    {
      available: false,
      stale: false,
      enabled: true,
      last_checked_at: null,
      next_scheduled_at: null,
      services: [
        {
          id: 'api',
          name: 'API',
          raw_passed: 0,
          raw_completed: 0,
          raw_rate: null,
          adjusted_passed: 0,
          adjusted_completed: 0,
          adjusted_rate: null,
          due_days: 0,
          coverage_completed: 0,
          coverage_rate: null,
          gaps: 0,
          earlier_unobserved: 89,
          days,
        },
      ],
    },
  );

  // Signed outage still shown above daily history
  assert.match(html, /Major outage[\s\S]*Signed Outage Active[\s\S]*Daily history unavailable/);
  // Zero denominator uses em dash, never NaN% or 100%
  assert.doesNotMatch(html, /NaN|Infinity|100\.00%/);
  assert.match(html, /class="daily-summary">—<\/span>/);
  // Marketing footer link preserved
  const footer = readFileSync(new URL('../../marketing/src/components/marketing/MarketingFooter.jsx', import.meta.url), 'utf8');
  assert.match(footer, /https:\/\/status\.webpulseanalytics\.tech\//);
});
