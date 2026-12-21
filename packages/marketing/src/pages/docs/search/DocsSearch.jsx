import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, X, ArrowUpRight } from 'lucide-react';
import { useDocs } from '../locales/useDocs';
import { buildIndex, searchSections } from './index';

export default function DocsSearch() {
    const { content, link, t } = useDocs();
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState(0);
    const dialog = useRef(null);
    const input = useRef(null);
    const index = useMemo(() => buildIndex(content), [content]);
    const results = searchSections(index, query);

    function open() {
        dialog.current.showModal();
        input.current.focus();
        input.current.select();
    }

    useEffect(() => {
        function shortcut(event) {
            if (event.defaultPrevented || event.target.closest('input,select,textarea,[contenteditable],dialog')) return;
            if (event.key === '/' || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
                event.preventDefault();
                open();
            }
        }
        document.addEventListener('keydown', shortcut);
        return () => document.removeEventListener('keydown', shortcut);
    }, []);

    function navigate(event) {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            dialog.current.close();
            return;
        }
        if (!results.length) return;
        if (event.key === 'Enter') {
            event.preventDefault();
            dialog.current.querySelectorAll('a')[selected].click();
        } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
            event.preventDefault();
            const next = (selected + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
            setSelected(next);
            dialog.current.querySelectorAll('a')[next].scrollIntoView({ block: 'nearest' });
        }
    }

    return (
        <>
            <button type="button" onClick={open} aria-haspopup="dialog" aria-keyshortcuts="/ Control+k Meta+k"
                className="flex min-w-0 flex-1 items-center gap-3 border border-[#393939] bg-[#101010] px-3 py-2 text-sm text-[#ccc] hover:border-[#777]">
                <Search size={16} className="shrink-0" />
                <span className="truncate">{t('Search docs')}</span>
                <kbd aria-hidden="true" className="ml-auto hidden border border-[#444] px-1.5 sm:block">/</kbd>
            </button>
            <dialog ref={dialog} onClick={event => { if (event.target === dialog.current) dialog.current.close(); }} aria-label={t('Search docs')} className="fixed inset-x-0 top-[10dvh] mx-auto w-[min(92vw,40rem)] max-h-[80dvh] overflow-hidden border border-[#444] bg-[#101010] text-white backdrop:bg-black/75">
                <div className="flex items-center gap-3 border-b border-[#333] px-4">
                    <Search size={18} />
                    <input ref={input} type="search" aria-label={t('Search docs')} placeholder={t('Search docs')}
                        autoComplete="off" value={query} maxLength={160} onKeyDown={navigate}
                        onChange={event => {
                            setQuery(event.target.value);
                            setSelected(0);
                            dialog.current.querySelector('ul').scrollTop = 0;
                        }}
                        className="min-w-0 flex-1 bg-transparent py-4 text-base" />
                    <button onClick={() => dialog.current.close()} aria-label={t('Close')} className="p-2"><X size={18} /></button>
                </div>
                <p role="status" className="px-5 py-3 text-sm text-[#bbb]">
                    {!results.length ? t('No matches. Try a different term.') : query.trim()
                        ? t('Search results') + ' (' + results.length + ')' : t('Suggested topics')}
                </p>
                <ul className="max-h-[calc(80dvh-8rem)] overflow-y-auto pb-2">
                    {results.map((result, i) => (
                        <li key={result.path}>
                            <Link to={link(result.path)} onClick={() => dialog.current.close()}
                                className={'flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#242424] ' + (selected === i ? 'bg-[#303030]' : '')}>
                                <span><span className="block text-xs text-[#bbb]">{result.title}</span>{result.heading}</span>
                                <ArrowUpRight size={16} className="shrink-0" />
                            </Link>
                        </li>
                    ))}
                </ul>
            </dialog>
        </>
    );
}
