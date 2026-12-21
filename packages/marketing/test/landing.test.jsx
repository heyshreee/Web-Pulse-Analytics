import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import Landing from '../src/pages/Landing';
import MarketingNav from '../src/components/marketing/MarketingNav';
import PricingTeaser from '../src/components/landing/PricingTeaser';
import { individualPlans } from '../src/data/plans';
import { docsContent } from '../src/pages/docs/docsContent';
import { existsSync } from 'node:fs';

const render = (page, path = '/') => renderToStaticMarkup(
  <MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>,
);

test('landing page offers both deployment paths and working operator references', () => {
  const html = render(<Landing />);
  for (const id of ['community', 'cloud']) {
    expect(docsContent.deployment.sections.some(section => section.id === id)).toBe(true);
    expect(html).toContain('href="/docs/deployment#' + id + '"');
  }
  expect(html).toContain('href="/privacy#collect"');
  const guides = [...html.matchAll(/\/blob\/main\/docs\/([^"]+\.md)"/g)];
  expect(guides).toHaveLength(6);
  for (const [, path] of guides) {
    expect(existsSync(new URL('../../../docs/' + path, import.meta.url))).toBe(true);
  }
});

test('deployment guide has one active navigation item within documentation', () => {
  const nav = render(<MarketingNav />, '/docs/deployment');
  expect(nav.match(/aria-current="page"/g)).toHaveLength(1);
  expect(nav).toMatch(/<a [^>]*aria-current="page"[^>]*>Deployments<\/a>/);
});

test('Cloud pricing reflects the catalog and holds checkout until enabled', () => {
  const held = render(<PricingTeaser billing={false} />);
  const enabled = render(<PricingTeaser billing />);
  expect(held).toContain('Paid checkout is currently unavailable.');
  expect(held).not.toContain('/register?plan=');
  expect(held).toContain('do not automatically renew');
  for (const plan of individualPlans) {
    expect(enabled).toContain('/register?plan=' + plan.id);
    const card = held.split('>' + plan.name + '</h3>')[1].split('</dl>')[0];
    for (const limit of plan.limits.filter(item => ['Allowed domains / project', 'Projects',
      'Data retention', 'Dashboard refresh interval', 'Tracked events / month'].includes(item.label))) {
      expect(card).toContain('>' + limit.value + '</dd>');
    }
  }
});
