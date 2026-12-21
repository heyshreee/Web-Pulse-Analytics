function normalize(text) {
    return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function searchable(value) {
    if (typeof value === 'string') return value;
    if (!value || typeof value !== 'object') return '';
    return Object.entries(value).filter(([key]) => !['type', 'to', 'lang', 'id'].includes(key))
        .map(([, child]) => searchable(child)).join(' ');
}

export function buildIndex(content) {
    return Object.entries(content).flatMap(([slug, page]) => {
        const path = '/docs/' + slug.replace(/^(api|tracking|guide)-/, (_, group) =>
            (group === 'guide' ? 'guides' : group) + '/');
        return page.sections.map((section, index) => ({
            path: path + '#' + section.id,
            title: page.title,
            heading: section.heading.replaceAll('`', ''),
            terms: normalize([page.title, section.heading, index === 0 ? page.description : '', searchable(section.blocks)].join(' ')),
        }));
    });
}

export function searchSections(entries, query) {
    const text = normalize(query);
    if (!text) return entries.filter(item => /#(quick-start|community|installation|api-keys)$/.test(item.path));
    const words = text.split(/\s+/);
    const score = entry => Number(normalize(entry.heading).includes(text)) * 2 + Number(normalize(entry.title).includes(text));
    return entries.filter(item => words.every(word => item.terms.includes(word)))
        .sort((a, b) => score(b) - score(a));
}
