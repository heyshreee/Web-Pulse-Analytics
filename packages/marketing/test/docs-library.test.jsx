import { expect, test } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { docsContent } from '../src/pages/docs/docsContent';
import { docsNav } from '../src/pages/docs/docsNav';
import { buildIndex, searchSections } from '../src/pages/docs/search';
import { languages, localizedLink } from '../src/pages/docs/locales/useDocs';
import DocsLayout from '../src/pages/docs/DocsLayout';

const modules = import.meta.glob('../src/pages/docs/locales/??.js', { eager: true });
const index = buildIndex(docsContent);

test('documentation has search, languages and navigation independent of marketing', () => {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/docs']}><DocsLayout /></MemoryRouter>);
    expect(html).not.toContain('data-marketing-nav');
    expect(html).toContain('Search docs');
    expect(html).toContain('Browse documentation');
    for (const label of Object.values(languages)) expect(html).toContain(label);
});

test('section search ranks headings, finds examples and resolves each nested route', () => {
    expect(index).toHaveLength(36);
    expect(new Set(index.map(item => item.path)).size).toBe(index.length);
    expect(searchSections(index, 'tracking ID')[0].path).toBe('/docs/tracking#tracking-id');
    expect(searchSections(index, 'single script tag').map(item => item.path)).toContain('/docs/tracking#installation');
    expect(searchSections(index, 'zzq_nonexistent')).toEqual([]);
    expect(searchSections(index, '  ').length).toBeGreaterThan(0);
    for (const { items } of docsNav) {
        for (const { to } of items) {
            expect(index.some(entry => entry.path === to || entry.path.startsWith(to + '#')), to).toBe(true);
        }
    }
});

test('language links preserve queries, sections and non-doc destinations', () => {
    expect(localizedLink('/docs?ref=app', 'es')).toBe('https://www.docs.webpulseanalytics.tech/?ref=app&lang=es');
    expect(localizedLink('/docs/api#errors', 'ja')).toBe('https://www.docs.webpulseanalytics.tech/docs/api?lang=ja#errors');
    expect(localizedLink('https://example.com', 'zh')).toBe('https://example.com');
});

function technicalFields(value) {
    if (!value || typeof value !== 'object') return [];
    return Object.entries(value).flatMap(([key, child]) =>
        ['code', 'id', 'to', 'lang', 'type'].includes(key) ? [[key, child]] : technicalFields(child));
}

test.each(Object.keys(languages).filter(code => code !== 'en'))('%s preserves all articles and technical examples', code => {
    const { default: translate, labels } = modules['../src/pages/docs/locales/' + code + '.js'];
    const localized = translate(docsContent);
    expect(Object.keys(localized)).toEqual(Object.keys(docsContent));
    expect(technicalFields(localized)).toEqual(technicalFields(docsContent));
    expect(labels['Search docs']).toBeTruthy();
    for (const [slug, article] of Object.entries(localized)) {
        expect(article.description).not.toBe(docsContent[slug].description);
    }
    const entries = buildIndex(localized);
    expect(entries.map(item => item.path)).toEqual(index.map(item => item.path));
    expect(searchSections(entries, localized.tracking.sections[0].heading).some(item => item.path === '/docs/tracking#installation')).toBe(true);
});
