import { expect, test, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import Deployment from '../src/pages/Deployment';
import Landing from '../src/pages/Landing';
import MarketingNav from '../src/components/marketing/MarketingNav';
import PricingTeaser from '../src/components/landing/PricingTeaser';
import { SAMPLE_STREAMS } from '../src/components/landing/sampleData';
import { platformLabel } from '../src/utils/platformLabel';
import { individualPlans } from '../src/data/plans';
import { docsContent } from '../src/pages/docs/docsContent';
import * as commerce from '../src/utils/useCommerce';

const render = (page, path = '/') => renderToStaticMarkup(
  <MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>,
);

test('landing page offers both deployment guides directly after the dashboard demo', () => {
  const html = render(<Landing />);

  expect(html).toContain('Understand your traffic,');
  expect(html).toContain('not your users.');
  expect(html).toContain('href="#preview"');
  expect(html).toContain('href="https://www.docs.webpulseanalytics.tech/"');
  expect(html).toContain('href="https://www.docs.webpulseanalytics.tech/docs/getting-started#quick-start"');
  expect(html).not.toContain('href="/docs');
  expect(html.split('<footer')[1]).toMatch(/href="https:\/\/status\.webpulseanalytics\.tech\/"[^>]*><span aria-hidden="true"[^>]*><\/span>System status<\/a>/);
  expect(html).toContain('Ingestion probe');
  expect(html).toContain('Traffic momentum');
  expect(html).toContain('Sample data');
  const preview = html.split('id="preview"')[1].split('</section>')[0];
  expect(preview).toContain('Manage plan');
  expect(preview).toContain('src="/logo-128.png"');
  expect(html.split('<header')[1].split('</header>')[0]).toContain('src="/logo-128.png"');
  expect(html.split('<footer')[1]).toContain('src="/logo-128.png"');
  expect(preview).not.toMatch(/<a\b|href=/);
  for (const label of ['Global Insights', 'Live visitors', 'Events tracked', 'Unique sessions', 'Capacity',
    'Live geography', 'Recent activity', 'Top ingress sources', 'Simulated traffic']) {
    expect(html).toContain(label);
  }
  expect(html).toContain('<canvas');
  expect(html).toContain('Next.js');
  for (const route of ['/integrations', '/blog']) expect(html.split('<footer')[1]).toContain('href="' + route + '"');
  expect(html).not.toMatch(/\bBeta\b|Dashboard version|dashboard-reports|:5175/i);
  const section = html.split('<section id="deployments"')[1].split('</section>')[0];
  expect(section.match(/<article /g)).toHaveLength(2);
  expect(section).toMatch(/href="\/cloud"[^>]*>Explore Cloud/);
  expect(section).toMatch(/href="\/self-hosted"[^>]*>Explore self-hosting/);
  expect(section).toContain('Explore self-hosting');
  expect(section).toContain('your server and database capacity');
  expect(section).not.toContain('/register?plan=');
  expect(section.match(/<th scope="row"/g)).toHaveLength(7);
  expect([...html.matchAll(/<section id="([^"]+)"/g)].map(match => match[1])).toEqual([
    'preview', 'deployments', 'features', 'capabilities', 'architecture', 'installation', 'integration',
    'use-cases', 'pricing', 'faq',
  ]);
});

test('sample page views expose a single selected visit and its details', () => {
  const html = render(<Landing />).split('<section id="features"')[1].split('</section>')[0];
  expect(html).toContain('aria-label="Sample page views"');
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  expect(html.match(/aria-pressed="false"/g)).toHaveLength(SAMPLE_STREAMS.length - 1);
  const [visit] = SAMPLE_STREAMS;
  expect(html.split('aria-live="polite"')[1]).toContain(`>${visit.path}</h3>`);
  for (const field of [visit.city, visit.country, visit.device, visit.referrer, visit.latency, visit.pop, visit.status]) {
    expect(html.split('<dl')[1]).toContain(field);
  }
});

test('deployment guide has one active navigation item within documentation', () => {
  const nav = render(<MarketingNav />, '/docs/deployment');
  expect(nav.match(/aria-current="page"/g)).toHaveLength(1);
  expect(nav).toMatch(/<a [^>]*aria-current="page"[^>]*>Docs<\/a>/);
});

test('Cloud pricing reflects the catalog and holds checkout until enabled', () => {
  const held = render(<PricingTeaser />);
  vi.spyOn(commerce, 'default').mockReturnValueOnce({ billing: true, promotions: false });
  const enabled = render(<PricingTeaser />);
  vi.restoreAllMocks();
  expect(held).toContain('Compare editions');
  expect(held).toContain('Self-Hosted');
  expect(held).toContain('View on GitHub');
  expect(held).toContain('Cloud Pro');
  expect(held).toContain('Start free on Nano');
  expect(held).not.toContain('14-day trial');
  expect(held).not.toContain('/register?plan=');
  expect(held).toContain('do not auto-renew');
  for (const plan of individualPlans) {
    expect(enabled).toContain('/register?plan=' + plan.id);
    const card = held.split('>' + plan.name + '</h3>')[1].split('</dl>')[0];
    for (const limit of plan.limits.filter(item => ['Projects',
      'Data retention', 'Dashboard refresh interval', 'Tracked events / month'].includes(item.label))) {
      expect(card).toContain('>' + limit.value + '</dd>');
    }
  }
});

test('deployment pages keep setup links and Cloud prices separate', () => {
  const cloud = render(<Deployment />, '/cloud');
  const community = render(<Deployment selfHosted />, '/self-hosted');
  for (const [id, html] of [['cloud', cloud], ['community', community]]) {
    expect(docsContent.deployment.sections.some(section => section.id === id)).toBe(true);
    expect(html).toContain('href="https://www.docs.webpulseanalytics.tech/docs/deployment#' + id + '"');
    expect(html).toContain('aria-controls="deploy-links"');
    expect(html).not.toContain('/register?plan=');
  }
  for (const plan of individualPlans) expect(cloud).toContain('>' + plan.name + '</h3>');
  expect(cloud).toContain('Paid checkout is currently unavailable.');
  expect(community).not.toContain('Cloud plans');
  expect(community).toContain('Docker Compose v2');
  expect(community).toContain('/docs/backup-restore.md');
});

test('footer only labels fresh public observations with a recognized state', () => {
  const now = Date.now();
  const reading = (status, age = 0) => ({
    success: true,
    data: { summary: { status, last_observation_at: new Date(now - age).toISOString() } },
  });
  expect(platformLabel(reading('operational'), now)).toBe('All systems operational');
  expect(platformLabel(reading('partial_outage'), now)).toBe('Partial outage');
  expect(platformLabel(reading('operational', 300001), now)).toBeNull();
  expect(platformLabel(reading('unknown'), now)).toBeNull();
  expect(platformLabel({ success: false }, now)).toBeNull();
});
