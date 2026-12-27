import { version } from '../../../package.json';
import DocsLanguage from './locales/DocsLanguage';
import { useDocs, languages, localizedLink } from './locales/useDocs';
import DocsSearch from './search/DocsSearch';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu, Languages, ArrowRight } from 'lucide-react';

import PageTransition from '../../components/PageTransition';
import DocsSidebar from './DocsSidebar';
import { resolveActiveTo } from './docsNav';

const CTA_LINKS = [
    { to: '/docs/getting-started', label: 'Getting Started' },
    { to: '/docs/api', label: 'API Reference' },
    { to: '/docs/security', label: 'Security Guide' },
];

export default function DocsLayout() {
    return <DocsLanguage><Workspace /></DocsLanguage>;
}

function Workspace() {
    const drawer = useRef(null);
    const navigate = useNavigate();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [sectionId, setSectionId] = useState(null);
    const [sectionIds, setSectionIds] = useState([]);
    const { language, t, link } = useDocs();
    const location = useLocation();
    const { pathname, hash } = location;

    useEffect(() => {
        const canonical = document.querySelector('link[rel="canonical"]');
        if (!canonical) return undefined;
        const original = canonical.href;
        canonical.href = localizedLink(pathname, language);
        return () => { canonical.href = original; };
    }, [pathname, language]);

    useEffect(() => {
        const previous = document.documentElement.lang;
        document.documentElement.lang = language;
        return () => { document.documentElement.lang = previous; };
    }, [language]);

    function selectLanguage(event) {
        const params = new URLSearchParams(location.search);
        const code = event.target.value;
        if (code === 'en') params.delete('lang');
        else params.set('lang', code);
        navigate({ pathname, search: params.toString(), hash });
    }

    // Client-side navigation does not pass through Vercel's index redirects.
    useEffect(() => {
        const { hostname, search } = window.location;
        const primary = 'www.docs.webpulseanalytics.tech';
        if (/^\/docs\/?$/.test(pathname) && hostname === primary) {
            window.location.replace('/' + search + hash);
        } else if (/^\/docs\/?$/.test(pathname) && ['webpulseanalytics.tech', 'www.webpulseanalytics.tech', 'docs.webpulseanalytics.tech'].includes(hostname)) {
            window.location.replace('https://' + primary + '/' + search + hash);
        }
    }, [pathname, hash]);

    const activeTo = useMemo(
        () => resolveActiveTo(pathname, hash ? hash.slice(1) : null, sectionId, sectionIds),
        [pathname, hash, sectionId, sectionIds]
    );

    // Scroll to the requested anchor. The document body is lazy loaded, so the
    // element may not exist on the first frames — keep looking for a moment
    // instead of dropping the fragment on the floor.
    useEffect(() => {
        if (!hash) return undefined;
        let raf;
        let attempts = 0;
        const scrollToHash = () => {
            const el = document.getElementById(hash.slice(1));
            if (!el) {
                if (attempts < 40) raf = requestAnimationFrame(scrollToHash);
                return;
            }
            // The sections carry `scroll-mt-24`, so the heading clears the
            // sticky navigation bar.
            el.scrollIntoView({ behavior: 'auto', block: 'start' });
        };
        raf = requestAnimationFrame(scrollToHash);
        return () => cancelAnimationFrame(raf);
    }, [pathname, hash]);

    // Track the section the reader is on so the rail can highlight it.
    useEffect(() => {
        let raf = null;
        const readSections = () => Array.from(document.querySelectorAll('main section[id]'));

        const update = () => {
            raf = null;
            const sections = readSections();
            const ids = sections.map((section) => section.id);
            setSectionIds((prev) =>
                prev.length === ids.length && prev.every((id, i) => id === ids[i]) ? prev : ids
            );

            const trigger = 140;
            let current = null;
            for (const section of sections) {
                if (section.getBoundingClientRect().top - trigger <= 0) current = section.id;
                else break;
            }
            // The final section stays current once the page is scrolled out.
            if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8) {
                const last = sections[sections.length - 1];
                if (last) current = last.id;
            }
            setSectionId((prev) => (prev === current ? prev : current));
        };

        const schedule = () => {
            if (raf === null) raf = requestAnimationFrame(update);
        };

        update();
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule);
        // The page body arrives lazily — re-read the sections once it lands.
        const main = document.querySelector('main');
        const observer = typeof MutationObserver !== 'undefined' && main
            ? new MutationObserver(schedule)
            : null;
        if (observer) observer.observe(main, { childList: true, subtree: true });
        return () => {
            window.removeEventListener('scroll', schedule);
            window.removeEventListener('resize', schedule);
            observer?.disconnect();
            if (raf !== null) cancelAnimationFrame(raf);
        };
    }, [pathname, language]);

    return (
        <div className="mkt-shell">
            <a className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-black focus:p-4" href="#main">{t('Skip to content')}</a>
            <div className="mx-auto flex max-w-[1400px]">
                <DocsSidebar activeTo={activeTo} variant="rail" />
                <div className="min-w-0 flex-1 px-4 pb-20 sm:px-8 lg:px-12">
                    <div className="sticky top-0 z-30 mx-auto flex max-w-3xl items-center gap-2 border-b border-[#222] bg-[#09090B] py-4 sm:gap-4">
                        <button className="p-2 lg:hidden" aria-label={t('Browse documentation')}
                            aria-expanded={sidebarOpen} aria-controls="docs-drawer"
                            onClick={() => { drawer.current.showModal(); setSidebarOpen(true); }}>
                            <Menu size={20} />
                        </button>
                        <DocsSearch />
                        <label className="flex items-center gap-1.5 text-sm">
                            <Languages size={17} aria-hidden="true" className="hidden sm:block" />
                            <select className="max-w-24 bg-[#09090B] py-2 text-white sm:max-w-none"
                                aria-label={t('Language')} value={language} onChange={selectLanguage}>
                                {Object.entries(languages).map(([code, name]) => (
                                    <option key={code} value={code} lang={code}>{name}</option>
                                ))}
                            </select>
                        </label>
                    </div>
                    <main id="main" className="mx-auto max-w-3xl pt-10 [overflow-wrap:anywhere]">
                        <a className="mb-4 inline-block font-mono text-xs text-[#aaa] hover:text-white" href="https://www.webpulseanalytics.tech/changelog">WebPulse v{version}</a>
                        <PageTransition><Outlet /></PageTransition>
                        {pathname.startsWith('/docs/') && pathname !== '/docs/' && (
                            <div className="mt-10 border-t border-[#222] pt-8">
                                <h2 className="mkt-h3">{t('Related guides')}</h2>
                                <div className="mt-5 flex flex-wrap gap-5">
                                    {CTA_LINKS.filter(item => item.to !== pathname).map(item => (
                                        <Link key={item.to} to={link(item.to)} className="mkt-link">
                                            {t(item.label)} <ArrowRight size={14} />
                                        </Link>
                                    ))}
                                </div>
                            </div>
                        )}
                    </main>
                </div>
            </div>
            <dialog ref={drawer} onClose={() => setSidebarOpen(false)} aria-label={t('Documentation')}
                onClick={event => { if (event.target === drawer.current) drawer.current.close(); }}
                className="m-0 h-dvh max-h-dvh w-72 max-w-[85vw] bg-[#0a0a0a] text-white backdrop:bg-black/70">
                <DocsSidebar activeTo={activeTo} variant="drawer" open={sidebarOpen} onNavigate={() => drawer.current.close()} />
            </dialog>
        </div>
    );
}
