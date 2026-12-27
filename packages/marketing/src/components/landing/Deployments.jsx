import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';

const options = [
  {
    name: 'WebPulse Cloud',
    description: 'Create a project and install the tracker. We run the dashboard, API and database for you.',
    features: [
      'Start free on the Nano plan',
      'Managed hosting and PostgreSQL storage',
      'WebPulse handles updates and maintenance',
      'Choose a plan as your traffic grows',
    ],
    guide: '/cloud',
    action: 'Explore Cloud',
  },
  {
    name: 'Self-Hosted Community',
    description: 'Run WebPulse on your own infrastructure. You decide where your data lives and when to upgrade.',
    features: [
      'Deploy with Docker Compose',
      'Keep analytics in your own PostgreSQL database',
      'Manage local accounts and access',
      'No WebPulse subscription or plan-based project cap',
    ],
    guide: '/self-hosted',
    action: 'Explore self-hosting',
  },
];

const comparison = [
  ['Hosting', 'WebPulse', 'Your server'],
  ['Database', 'Managed PostgreSQL', 'Your PostgreSQL instance'],
  ['Deployment', 'WebPulse', 'You deploy with Docker Compose'],
  ['Updates', 'WebPulse', 'You schedule upgrades'],
  ['Maintenance', 'WebPulse', 'You manage security, backups and recovery'],
  ['Cost', 'Free and paid plans', 'You cover infrastructure costs'],
  ['Projects', 'Plan limits apply', 'No plan-based cap'],
];

export default function Deployments() {
  return (
    <section id="deployments" aria-labelledby="deployment-title" className="scroll-mt-16 bg-[#09090B] pt-20 sm:pt-24">
      <div className="mkt-container">
        <div className="pb-20 sm:pb-24">
          <h2 id="deployment-title" className="mkt-h2">Cloud vs Self-Hosted</h2>
          <p className="mkt-lead mt-4 text-[#B3B3AF]">
            The tracker stays the same. You choose who runs the server and manages the database.
          </p>

          <div className="landing-glass mt-10 grid divide-y divide-white/15 md:grid-cols-2 md:divide-x md:divide-y-0">
            {options.map(({ name, description, features, guide, action }) => (
              <article key={guide} className="flex flex-col p-6 md:p-9">
                <h3 className="mkt-h3">{name}</h3>
                <p className="mkt-body mt-3 max-w-[48ch] text-[#B3B3AF]">{description}</p>
                <ul className="my-7 list-disc space-y-2 pl-5 text-base marker:text-neutral-500 text-[#EDEDED]">
                  {features.map(feature => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
                <Link className="mkt-link mt-auto self-start" to={guide}>
                  {action}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>

          <details className="group mt-2 border-b border-white/15">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-sm font-medium focus-visible:outline-white">
              Compare hosting, costs and responsibilities
              <ChevronDown size={16} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <table className="w-full table-fixed text-left text-xs leading-relaxed sm:text-sm">
              <caption className="sr-only">Cloud and Self-Hosted responsibilities</caption>
              <thead>
                <tr className="border-t border-white/10">
                  {['Area', 'Cloud', 'Self-Hosted'].map(title => (
                    <th key={title} scope="col" className="py-4 font-medium">{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-[#B3B3AF]">
                {comparison.map(([area, cloud, community]) => (
                  <tr key={area} className="border-t border-white/10 align-top">
                    <th scope="row" className="py-3 pr-1 font-medium text-[#EDEDED]">{area}</th>
                    <td className="py-3 pr-2">{cloud}</td>
                    <td className="py-3">{community}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="pb-6 pt-3 text-sm text-[#B3B3AF]">
              On Community, your server and database capacity determine how much traffic you can handle.
            </p>
          </details>
        </div>
      </div>
    </section>
  );
}
