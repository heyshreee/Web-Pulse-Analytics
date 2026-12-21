import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { docsContent } from '../src/pages/docs/docsContent';
import { resolveActiveTo } from '../src/pages/docs/docsNav';

const guide = docsContent.deployment;
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

test('deployment guide is discoverable and each setup link resolves to a section', () => {
  const route = '/docs/deployment';
  const sections = guide.sections.map(section => section.id);
  expect(read('../public/sitemap.xml')).toContain(route + '</loc>');
  expect(resolveActiveTo(route, '', null, sections)).toBe(route);
  const links = guide.sections.find(section => section.id === 'compare').blocks.find(block => block.type === 'links');
  const direct = 'https://www.docs.webpulseanalytics.tech' + route;
  expect(links.items.map(item => item.to)).toEqual([direct + '#cloud', direct + '#community']);
  for (const { to } of links.items) {
    const hash = to.split('#')[1];
    expect(sections).toContain(hash);
    expect(resolveActiveTo(route, hash, hash, sections)).toBe(route);
  }
});

test('self-host instructions match the operator guide and send tracking only to the local API', () => {
  const instructions = read('../../../docs/self-host-mode.md');
  const community = guide.sections.find(section => section.id === 'community');
  const snippets = community.blocks.filter(block => block.type === 'code');
  expect(snippets).toHaveLength(2);
  for (const { code } of snippets) expect(instructions).toContain(code);
  expect(snippets[0].code).toContain('-f docker-compose.self-host.yml --profile full');
  expect(snippets[1].code).toContain('data-api="http://localhost:3000/api/v1"');
  expect(JSON.stringify(community)).not.toContain('webpulseanalytics.tech');
});

test('manual checks distinguish isolated, hosted and private targets', () => {
  const section = guide.sections.find(item => item.id === 'manual-testing');
  const rows = section.blocks.find(block => block.type === 'table').rows;
  expect(rows).toHaveLength(4);
  expect(rows[0][1]).toContain('cloudMode=true');
  expect(rows[1][1]).toContain('billingEnabled=false');
  expect(rows[2][1]).toContain('unchanged');
  expect(rows[3][1]).toContain('your own HTTPS');
  expect(JSON.stringify(section)).toContain('Razorpay Test Mode');
  expect(read('../../../docs/manual-testing.md')).toContain('/api/v1/meta');
});
