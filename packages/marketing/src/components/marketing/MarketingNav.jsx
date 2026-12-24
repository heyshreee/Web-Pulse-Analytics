import { documentationUrl } from '@webpulse/utilities';
import DeployMenu from './DeployMenu';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { REPO_URL } from './MarketingFooter';
import { Github, Menu, X } from 'lucide-react';
import Logo from '../Logo';
import { MARKETING_LINKS } from '../../data/marketingNav';
import { getCanonicalAppUrl } from '../../utils/urls';

/**
 * Primary Editorial Noir top navigation bar.
 * Sticky, keyboard-accessible, preserves V1 login/register links.
 */
function ProjectLinks() {
  return (
    <>
      <a href="https://status.webpulseanalytics.tech/" className="mkt-navlink flex h-8 items-center gap-2 text-[13px]">
        <span className="mkt-live-dot platform-pulse" aria-hidden="true" />Status
      </a>
      <a href={REPO_URL} target="_blank" rel="noopener noreferrer" aria-label="WebPulse on GitHub"
        className="mkt-navlink inline-flex size-8 items-center justify-center">
        <Github size={18} aria-hidden="true" />
      </a>
    </>
  );
}

export default function MarketingNav() {
  const { pathname } = useLocation();
  const v1Url = getCanonicalAppUrl('v1');
  const [openPath, setOpenPath] = useState(null);
  const menuButton = useRef(null);
  const open = openPath === pathname;

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenPath(null);
        menuButton.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const isActive = (to) =>
    to === documentationUrl()
      ? pathname === '/docs' ||
        pathname.startsWith('/docs/') ||
        (pathname === '/' && globalThis.location?.hostname === 'www.docs.webpulseanalytics.tech')
      : pathname === to || pathname.startsWith(`${to}/`);

  return (
    <header
      data-marketing-nav=""
      className="sticky top-0 z-50 border-b border-white/[0.08] bg-[#09090B]/85 backdrop-blur-md"
    >
      <div className="mkt-container flex h-14 items-center justify-between gap-6">
        <Logo className="shrink-0" />

        <nav aria-label="Main" className="hidden items-center gap-6 lg:flex">
          {MARKETING_LINKS.map((l) =>
            l.to === '/features' ? (
              <DeployMenu key={l.to} />
            ) : (
              <Link
                key={l.to}
                to={l.to}
                aria-current={isActive(l.to) ? 'page' : undefined}
                className={`mkt-navlink py-2 text-sm font-medium transition-colors ${
                  isActive(l.to) ? 'text-[#FFFFFF]' : 'text-[#B3B3AF] hover:text-[#FFFFFF]'
                }`}
              >
                {l.label}
              </Link>
            ),
          )}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <ProjectLinks />
          <a href={`${v1Url}/login`} className="mkt-btn mkt-btn-ghost mkt-btn-sm">
            Sign in
          </a>
          <a href={`${v1Url}/register`} className="mkt-btn mkt-btn-primary mkt-btn-sm">
            Start free
          </a>
        </div>

        <button
          type="button"
          onClick={() => setOpenPath(open ? null : pathname)}
          ref={menuButton}
          aria-expanded={open}
          aria-controls="marketing-mobile-nav"
          aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-white/15 bg-[#0E0E11] text-[#FFFFFF] transition-colors hover:border-white/30 lg:hidden"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div
          id="marketing-mobile-nav"
          className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-white/[0.08] bg-[#09090B] lg:hidden"
        >
          <nav aria-label="Mobile" className="mkt-container flex flex-col py-4">
            {MARKETING_LINKS.map((l) =>
              l.to === '/features' ? (
                <DeployMenu key={l.to} mobile onNavigate={() => setOpenPath(null)} />
              ) : (
                <Link
                  key={l.to}
                  to={l.to}
                  aria-current={isActive(l.to) ? 'page' : undefined}
                  onClick={() => setOpenPath(null)}
                  className={`border-b border-white/[0.08] py-3.5 text-base font-medium transition-colors ${
                    isActive(l.to) ? 'text-[#FFFFFF]' : 'text-[#EDEDEF] hover:text-[#FFFFFF]'
                  }`}
                >
                  {l.label}
                </Link>
              ),
            )}

            <div className="mt-4 flex flex-col gap-2.5 pt-2">
              <a href={`${v1Url}/register`} className="mkt-btn mkt-btn-primary mkt-btn-lg w-full text-center">
                Start free
              </a>
              <div className="flex items-center justify-between gap-3">
                <ProjectLinks />
                <a href={`${v1Url}/login`} className="mkt-btn mkt-btn-secondary mkt-btn-md text-center">
                  Sign in
                </a>
              </div>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
