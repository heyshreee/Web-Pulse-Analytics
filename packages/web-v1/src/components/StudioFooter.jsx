import { version } from '../../package.json';
import { documentationUrl } from '@webpulse/utilities';

export default function StudioFooter({ showStatus, connected }) {
    return (
        <footer className="h-[28px] border-t border-[var(--wp-border-subtle)] px-4 flex items-center justify-between text-[11px] font-mono text-[var(--wp-text-muted)] bg-[var(--wp-bg-canvas)] select-none shrink-0">
            <div className="flex items-center gap-2">
                <span className="hidden sm:inline">WebPulse Studio</span>
                <a className="hover:text-[var(--wp-text-primary)]" href="https://www.webpulseanalytics.tech/changelog">v{version}</a>
                <span aria-hidden="true">•</span>
                <a href="/features" className="hidden min-[400px]:inline-flex items-center h-6 hover:text-[var(--wp-text-secondary)] transition-colors">How it works</a>
                <span className="hidden min-[400px]:inline" aria-hidden="true">•</span>
                <a href={documentationUrl()} className="inline-flex items-center h-6 text-[var(--wp-text-secondary)] hover:text-[var(--wp-text-primary)] transition-colors">Docs</a>
            </div>
            {showStatus && (
                <div role="status" className="flex items-center gap-1.5">
                    {connected && <span className="wp-live-dot" />}
                    <span>{connected ? 'Connected' : 'Disconnected'}</span>
                </div>
            )}
        </footer>
    );
}
