import { createContext, useContext } from 'react';
import { documentationUrl } from '@webpulse/utilities';
import { docsContent } from '../docsContent';

export const languages = {
    en: 'English', es: 'Español', ja: '日本語', pt: 'Português', zh: '简体中文',
    ru: 'Русский', fr: 'Français', ko: '한국어', de: 'Deutsch',
};

const origin = documentationUrl();

export function localizedLink(route = '/docs', language = 'en') {
    const href = route.startsWith('/') ? documentationUrl(route) : route;
    if (language === 'en' || !href.startsWith(origin)) return href;
    const url = new URL(href);
    url.searchParams.set('lang', language);
    return url.href;
}

export function createLocale(language, content, labels) {
    return {
        language,
        content,
        t: text => labels[text] ?? text,
        link: route => localizedLink(route, language),
    };
}

export const DocsContext = createContext(createLocale('en', docsContent, {}));
export const useDocs = () => useContext(DocsContext);
