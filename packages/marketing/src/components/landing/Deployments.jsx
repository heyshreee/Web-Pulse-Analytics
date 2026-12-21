import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const options = [
  {
    name: 'WebPulse Cloud',
    description: 'Start free on Nano. We host the dashboard, API and database, and handle updates as your traffic grows.',
    guide: 'cloud',
    action: 'Get started with Cloud',
  },
  {
    name: 'Self-Hosted Community',
    description: 'Run WebPulse and PostgreSQL on your own server with Docker Compose. You manage access, backups and updates.',
    guide: 'community',
    action: 'Read the self-hosting guide',
  },
];

export default function Deployments() {
  return (
    <section id="deployments" className="scroll-mt-16 bg-[#050505] pb-20 sm:pb-24">
      <div className="mkt-container">
        <div className="grid gap-12 border-t border-white/10 pt-16 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="mkt-h2">Cloud or self-hosted?</h2>
            <p className="mkt-lead mt-4 max-w-[42ch] text-[#B3B3AF]">
              Use the same tracking script either way. Choose who runs the server and stores your data.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:col-span-8">
            {options.map(({ name, description, guide, action }) => (
              <div key={guide} className="flex flex-col items-start bg-[#0A0A0A] p-6 sm:p-7">
                <h3 className="mkt-h3">{name}</h3>
                <p className="mkt-body mb-6 mt-3 text-[#B3B3AF]">{description}</p>
                <Link className="mkt-link mt-auto" to={'/docs/deployment#' + guide}>
                  {action}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
