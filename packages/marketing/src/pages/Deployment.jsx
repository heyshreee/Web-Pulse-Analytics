import { documentationUrl } from '@webpulse/utilities';
import { useEffect } from 'react';
import { CANONICAL_DOMAINS } from '@webpulse/constants';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import MarketingShell from '../components/marketing/MarketingShell';
import { REPO_URL } from '../components/marketing/MarketingFooter';
import { individualPlans, formatINR } from '../data/plans';
import { getCanonicalAppUrl } from '../utils/urls';
import useCommerce from '../utils/useCommerce';

const cloud = {
  title: 'WebPulse Cloud',
  path: '/cloud',
  headline: 'Track your site. We’ll run the servers.',
  summary: 'Start free on Nano. WebPulse hosts the dashboard, API and PostgreSQL database and handles updates for you.',
  guide: documentationUrl('/docs/deployment#cloud'),
  action: 'Cloud setup guide',
  steps: [
    ['Create a project', 'Sign in to the V1 dashboard, create a project and verify the website origin where your tracker will run.'],
    ['Add the tracker', 'Copy the installation snippet from your project into the head of your site. Each project has its own tracking ID.'],
    ['Check your first visit', 'Open a page on the verified site. Look for its route in the activity feed, then compare pages and traffic sources in the dashboard.'],
  ],
};

const community = {
  title: 'Self-Hosted Community',
  path: '/self-hosted',
  headline: 'Run WebPulse on your own server.',
  summary: 'Keep your analytics in your own PostgreSQL database. You control access, backups and upgrades. No WebPulse subscription is required.',
  guide: documentationUrl('/docs/deployment#community'),
  action: 'Installation guide',
  steps: [
    ['Prepare a private host', 'Install Docker Compose v2 and check out the repository. Reserve local ports 3000, 5173–5174 and 8080. The full stack includes PostgreSQL 17, PostgREST and a private gateway.'],
    ['Configure the instance', 'Create a private .env file with Cloud and billing disabled. Follow the installation guide to generate independent database and signing secrets and set the initial administrator credentials.'],
    ['Start and verify', 'Run the two Compose files together. Check /health and confirm that cloudMode and billingEnabled are false at /api/v1/meta. Sign in on port 5173, remove the bootstrap credentials and restart with the same volume.'],
  ],
};

const operations = [
  ['Domains and HTTPS', 'Serve static dashboard builds behind a trusted HTTPS proxy. Set your public dashboard and API origins, verify the tracked domain and keep database and gateway ports private.'],
  ['Database options', 'The bundled stack needs no hosted Supabase account. For an existing Supabase-compatible stack, use the base Compose configuration and keep service credentials on the server.'],
  ['Backups and upgrades', 'Back up PostgreSQL and uploads separately. Test a restore on an isolated host before upgrading. Keep the Compose project name and volume stable across releases.'],
  ['Missing visits', 'Check the API health response and container status. Verify the tracker points to your API, then compare the website origin and tracking ID with your project settings.'],
];

function CloudPlans({ billing }) {
  return (
    <>
      <h2 className="mkt-h2">Cloud plans</h2>
      <div className="my-8 grid gap-px rounded-lg overflow-hidden border border-white/[0.08] bg-white/[0.08] sm:grid-cols-2 lg:grid-cols-4">
        {individualPlans.map(plan => (
          <div key={plan.id} className="bg-[#0E0E11] p-6">
            <h3 className="mkt-h3">{plan.name}</h3>
            <p className="my-3 text-sm text-[#B3B3AF]">
              <span className="metric-num text-4xl font-medium text-white">{formatINR(plan.amount)}</span> / month
            </p>
            <p className="text-sm text-[#B3B3AF]">{plan.description}</p>
          </div>
        ))}
      </div>
      {!billing && <p className="mb-4 text-sm text-[#B3B3AF]">Paid checkout is currently unavailable.</p>}
      <Link className="mkt-link" to="/pricing">Compare plan limits <ArrowRight size={16} aria-hidden="true" /></Link>
    </>
  );
}

export default function Deployment({ selfHosted = false }) {
  const { cloud: managed, billing } = useCommerce();
  const signup = managed ? getCanonicalAppUrl('v1') : CANONICAL_DOMAINS.APP_V1;
  const page = selfHosted ? community : cloud;
  const other = selfHosted ? cloud : community;
  useEffect(() => {
    const title = document.title;
    const canonical = document.querySelector('link[rel="canonical"]');
    const original = canonical?.href;
    document.title = selfHosted ? 'Self-Hosted Community | WebPulse' : 'WebPulse Cloud | Managed web analytics';
    if (canonical) canonical.href = CANONICAL_DOMAINS.MARKETING_WWW + page.path;
    return () => {
      document.title = title;
      if (canonical) canonical.href = original;
    };
  }, [page, selfHosted]);

  return (
    <MarketingShell grid>
      <section className="mkt-container grid gap-12 py-16 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <div>
          <p className="mb-5 font-mono text-xs uppercase tracking-widest text-[#B3B3AF]">{page.title}</p>
          <h1 className="mkt-h1 max-w-[16ch]">{page.headline}</h1>
          <p className="mkt-lead mt-6 max-w-[48ch] text-[#EDEDEF]">{page.summary}</p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            {selfHosted ? (
              <a className="mkt-btn mkt-btn-secondary mkt-btn-md" href={REPO_URL}>View repository</a>
            ) : (
              <a className="mkt-btn mkt-btn-primary mkt-btn-md" href={signup + '/register'}>Start free on Cloud</a>
            )}
            <Link className={selfHosted ? 'mkt-btn mkt-btn-primary mkt-btn-md' : 'mkt-link'} to={page.guide}>
              {page.action} <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="divide-y divide-[#222] border border-[#222] bg-[#0E0E11]">
          {page.steps.map(([title, body], index) => (
            <div className="flex gap-4 p-5 sm:gap-6 sm:p-7" key={title}>
              <span className="font-mono text-sm text-[#B3B3AF]" aria-hidden="true">0{index + 1}</span>
              <div>
                <h2 className="mkt-h3">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#B3B3AF]">{body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="border-t border-[#222] bg-[#0E0E11] py-16">
        <div className="mkt-container">
          {selfHosted ? (
            <>
              <h2 className="mkt-h2">Operating your instance</h2>
              <div className="my-8 grid gap-px bg-[#222] md:grid-cols-2">
                {operations.map(([title, body]) => (
                  <div className="bg-[#09090B] p-6" key={title}>
                    <h3 className="mkt-h3">{title}</h3>
                    <p className="mkt-body mt-3 text-[#B3B3AF]">{body}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-6">
                <a className="mkt-link" href={REPO_URL + '/blob/main/docs/deployment/community.md'}>Base Compose setup</a>
                <a className="mkt-link" href={REPO_URL + '/blob/main/docs/backup-restore.md'}>Backup and restore</a>
                <Link className="mkt-link" to={documentationUrl('/docs/deployment#manual-testing')}>Test your instance</Link>
              </div>
            </>
          ) : <CloudPlans billing={billing} />}
        </div>
      </section>
      <div className="mkt-container py-12">
        <Link className="mkt-link" to={other.path}>Explore {other.title} <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    </MarketingShell>
  );
}
