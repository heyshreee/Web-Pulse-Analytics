import { createElement, lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import { docsContent } from '../docsContent';
import { createLocale, DocsContext, languages } from './useDocs';

const modules = import.meta.glob('./??.js');
const providers = new Map(Object.keys(languages).filter(code => code !== 'en').map(code => [
    code,
    lazy(async () => {
        const { default: translate, labels } = await modules[`./${code}.js`]();
        const value = createLocale(code, translate(docsContent), labels);
        return { default: ({ children }) => <DocsContext.Provider value={value}>{children}</DocsContext.Provider> };
    }),
]));

export default function DocsLanguage({ children }) {
    const { search } = useLocation();
    const Provider = providers.get(new URLSearchParams(search).get('lang'));
    if (!Provider) return children;
    return (
        <Suspense fallback={<div className="mkt-shell p-8" aria-busy="true">WebPulse Docs…</div>}>
            {createElement(Provider, null, children)}
        </Suspense>
    );
}
