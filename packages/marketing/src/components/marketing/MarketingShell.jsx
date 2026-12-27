import MarketingNav from './MarketingNav';
import MarketingFooter from './MarketingFooter';
import PageTransition from '../PageTransition';

/**
 * Compatibility export; kept as null to keep header chrome architectural and clean.
 */
export function PreviewNotice() {
  return null;
}

/**
 * Shared Editorial Noir shell for all marketing routes:
 * skip-to-content link, navigation, transition, and footer.
 */
export default function MarketingShell({ children, transition = true, landing = false }) {
  return (
    <div className={landing ? 'mkt-shell mkt-landing' : 'mkt-shell'}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-[#FFFFFF] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#09090B]"
      >
        Skip to content
      </a>


      <MarketingNav />

      <main id="main" className="relative z-10">
        {transition ? <PageTransition>{children}</PageTransition> : children}
      </main>

      <MarketingFooter />
    </div>
  );
}
