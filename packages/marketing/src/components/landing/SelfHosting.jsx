import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { REPO_URL } from '../marketing/MarketingFooter';

const guides = [
  ['Docker deployment and PostgreSQL setup', 'self-host-mode.md'],
  ['Environment variables', 'environment-variables.md'],
  ['HTTPS and reverse proxy configuration', 'deployment/community.md'],
  ['Upgrades', 'deployment/dual-release.md'],
  ['Backup and recovery', 'backup-restore.md'],
  ['Manual testing checklist', 'manual-testing.md'],
];

export default function SelfHosting() {
  return (
    <section id="self-hosting" className="mkt-container grid scroll-mt-16 gap-10 py-16 sm:py-24 md:grid-cols-2">
      <div>
        <h2 className="mkt-h2 max-w-[21ch] text-balance">Take control of your analytics infrastructure.</h2>
        <p className="mt-5 max-w-[50ch] text-[#B3B3AF]">
          Run WebPulse Community on your own server. Review the open-source repository
          for the license, system requirements and support available for your release.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-5">
          <a href={REPO_URL} className="mkt-btn mkt-btn-secondary mkt-btn-md">
            View GitHub Repository <ArrowUpRight className="size-4" aria-hidden="true" />
          </a>
          <Link to="/docs/deployment#community" className="mkt-link">Read Self-Hosting Documentation</Link>
        </div>
      </div>
      <nav aria-label="Self-hosting guides" className="divide-y divide-white/15 border-y border-white/15">
        {guides.map(([label, path]) => (
          <a key={path} href={REPO_URL + '/blob/main/docs/' + path}
            className="flex items-center justify-between gap-4 py-4 text-[#C8C8C4] hover:text-white">
            {label}<ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
          </a>
        ))}
      </nav>
    </section>
  );
}
