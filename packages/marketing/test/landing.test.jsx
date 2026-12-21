import { expect, test, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import Landing from '../src/pages/Landing';
import MarketingNav from '../src/components/marketing/MarketingNav';
import PricingTeaser from '../src/components/landing/PricingTeaser';
import { individualPlans } from '../src/data/plans';
import { docsContent } from '../src/pages/docs/docsContent';
import * as commerce from '../src/utils/useCommerce';

const render = (page, path = '/') => renderToStaticMarkup(
  <MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>,
);

test('landing page offers both deployment guides directly after the dashboard demo', () => {
  const html = render(<Landing />);
  for (const id of ['community', 'cloud']) {
    expect(docsContent.deployment.sections.some(section => section.id === id)).toBe(true);
    expect(html).toContain('href="/docs/deployment#' + id + '"');
  }
  expect(html).toContain('Understand your traffic,');
  expect(html).toContain('not your users.');
  expect(html).toContain('href="#preview"');
  expect(html).toContain('Ingestion probe');
  const section = html.split('<section id="deployments"')[1].split('</section>')[0];
  expect(section.match(/<article /g)).toHaveLength(2);
  expect(section).toContain('Explore Cloud');
  expect(section).toContain('Explore self-hosting');
  expect(section).toContain('your server and database capacity');
  expect(section).not.toContain('/register?plan=');
  expect(section.match(/<th scope="row"/g)).toHaveLength(7);
  expect([...html.matchAll(/<section id="([^"]+)"/g)].map(match => match[1])).toEqual([
    'preview', 'deployments', 'features', 'capabilities', 'architecture', 'integration',
    'use-cases', 'pricing', 'faq',
  ]);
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
