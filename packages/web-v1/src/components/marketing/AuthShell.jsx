import { documentationUrl } from '@webpulse/utilities';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Logo from '../Logo';
import PageTransition from '../PageTransition';
import EditorialGlobe from './EditorialGlobe';
import { getCanonicalAppUrl } from '../../utils/auth';

export function AuthTabs({ active }) {
  const { search } = useLocation();
  const base =
    'flex-1 rounded-md py-2 text-center text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF]';

  return (
    <div
      className="noir-auth-tabs mb-4 grid grid-cols-2 gap-1 rounded-md border border-white/[0.14] bg-[#0E0E11] p-1"
      role="tablist"
      aria-label="Authentication mode"
    >
      <Link
        to={`/login${search}`}
        role="tab"
        aria-selected={active === 'login'}
        aria-current={active === 'login' ? 'page' : undefined}
        className={`${base} ${
          active === 'login'
            ? 'bg-[#141418] text-white border-b border-[#5e6ad2]'
            : 'text-[#8A8F98] hover:text-[#FFFFFF]'
        }`}
      >
        Sign in
      </Link>
      <Link
        to={`/register${search}`}
        role="tab"
        aria-selected={active === 'register'}
        aria-current={active === 'register' ? 'page' : undefined}
        className={`${base} ${
          active === 'register'
            ? 'bg-[#141418] text-white border-b border-[#5e6ad2]'
            : 'text-[#8A8F98] hover:text-[#FFFFFF]'
        }`}
      >
        Create account
      </Link>
    </div>
  );
}

export default function AuthShell({ children, legal = true, showGlobe = false, useDemoColors = false }) {
  const marketingUrl = getCanonicalAppUrl('marketing');
  const year = new Date().getFullYear();

  return (
    <div className="mkt-shell relative flex min-h-dvh flex-col bg-[#09090B] text-[#FFFFFF] selection:bg-[#FFFFFF] selection:text-[#09090B]">
      <header className="relative z-10 border-b border-white/[0.08] bg-[#09090B]/85 backdrop-blur-sm">
        <div className="noir-auth-header-inner mx-auto flex h-14 w-full max-w-[1160px] items-center justify-between gap-4 px-5 sm:px-8">
          <Logo
            href={marketingUrl}
            className="shrink-0 [&_img]:!invert-0 [&_span]:!text-[#FFFFFF] [&_span]:!font-sans [&_span]:!font-semibold"
          />

          <div className="flex items-center gap-5">
            <a
              href={marketingUrl}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md border border-white/[0.14] bg-[#0E0E11] px-3 py-1.5 font-mono text-xs text-[#EDEDEF] transition-colors hover:border-white/30 hover:text-[#FFFFFF]"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Back to site
            </a>
          </div>
        </div>
      </header>

      <main
        id="auth-main"
        className="relative z-10 flex flex-1 flex-col px-4 py-8"
      >
        <PageTransition className="mx-auto my-auto w-full max-w-[404px]">
          {children}
        </PageTransition>
      </main>

      {showGlobe && (
        <div className="noir-auth-horizon pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
          <div className="noir-globe-stage absolute inset-x-0 bottom-0 h-[260px] sm:h-[360px] lg:h-[460px] overflow-hidden">
            <EditorialGlobe useDemoColors={useDemoColors} className="h-full w-full" />
          </div>
        </div>
      )}

      <footer className="relative z-10 border-t border-white/[0.08] bg-[#09090B]/80 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-[1160px] flex-col items-center justify-between gap-2.5 px-5 py-4 text-center text-xs text-[#8A8F98] sm:flex-row sm:px-8 sm:text-left">
          {legal ? (
            <p className="leading-relaxed">
              By continuing, you agree to our{' '}
              <Link
                to="/terms"
                className="text-[#EDEDEF] underline underline-offset-4 transition-colors hover:text-[#FFFFFF]"
              >
                Terms
              </Link>{' '}
              and{' '}
              <Link
                to="/privacy"
                className="text-[#EDEDEF] underline underline-offset-4 transition-colors hover:text-[#FFFFFF]"
              >
                Privacy Policy
              </Link>
              .
            </p>
          ) : (
            <p className="font-mono">Zero client cookies &middot; HttpOnly session auth</p>
          )}

          <div className="flex flex-wrap items-center justify-center gap-5 font-mono">
            <a href={documentationUrl()} className="transition-colors hover:text-[#FFFFFF]">
              Docs
            </a>
            <a href={`${marketingUrl}/pricing`} className="transition-colors hover:text-[#FFFFFF]">
              Pricing
            </a>
            <a href={`${marketingUrl}/security`} className="transition-colors hover:text-[#FFFFFF]">
              Security
            </a>
            <span className="text-[#8E8E88]">&copy; {year} WebPulse Analytics</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
