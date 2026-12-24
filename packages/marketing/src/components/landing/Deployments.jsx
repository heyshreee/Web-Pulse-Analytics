import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Cloud, Server } from 'lucide-react';

const options = [
  {
    name: 'WebPulse Cloud',
    edition: 'Managed',
    icon: <Cloud size={28} strokeWidth={1.5} aria-hidden="true" />,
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
    edition: 'Community',
    icon: <Server size={28} strokeWidth={1.5} aria-hidden="true" />,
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
        <div className="border-b border-white/10 pb-16 sm:pb-20">
          <p className="mb-4 font-mono text-xs uppercase tracking-widest text-[#B3B3AF]">
            Cloud vs Self-Hosted
          </p>
          <h2 id="deployment-title" className="mkt-h2">One analytics platform. Two ways to own it.</h2>
          <p className="mkt-lead mt-4 text-[#B3B3AF]">
            Use the same tracker with managed hosting or your own server.
          </p>

          <div className="mt-10 grid rounded-lg overflow-hidden border border-white/[0.08] bg-white/[0.08] gap-px md:grid-cols-2">
            {options.map(({ name, edition, icon, description, features, guide, action }) => (
              <article key={guide} className="flex flex-col bg-[#0E0E11] p-5 sm:p-8">
                <div className="flex items-center justify-between text-[#EDEDEF]">
                  {icon}
                  <span className="font-mono text-xs uppercase tracking-widest">{edition}</span>
                </div>
                <h3 className="mt-6 text-2xl font-semibold tracking-tight">{name}</h3>
                <p className="mkt-body mt-3 max-w-[48ch] text-[#B3B3AF]">{description}</p>
                <ul className="my-7 space-y-3 border-t border-white/10 pt-6 text-sm text-[#EDEDED]">
                  {features.map(feature => (
                    <li key={feature} className="flex items-start gap-3">
                      <Check size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Link className={`mkt-btn mkt-btn-md mt-auto self-start ${guide === '/cloud' ? 'mkt-btn-primary' : 'mkt-btn-secondary'}`} to={guide}>
                  {action}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>

          <details className="group mt-5 bg-[#0E0E11] px-4 sm:px-8">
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
