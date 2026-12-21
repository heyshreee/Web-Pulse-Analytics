import { Cloud, Server, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

const comparison = [
  ['Infrastructure', 'WebPulse manages it', 'You manage it'],
  ['Application hosting', 'Included', 'Your server'],
  ['Database', 'Managed PostgreSQL', 'Your PostgreSQL'],
  ['Deployment', 'Managed releases', 'Manual or automated'],
  ['Updates', 'WebPulse schedules releases', 'You choose when to upgrade'],
  ['Monitoring', 'WebPulse monitors the platform', 'You monitor your services'],
  ['Data storage', 'WebPulse infrastructure', 'Your infrastructure'],
  ['Configuration', 'Workspace settings', 'Environment variables'],
  ['Maintenance', 'WebPulse', 'Your team'],
  ['Scalability', 'Cloud plan limits', 'Your infrastructure capacity'],
];

export default function Deployments({ cloudStart }) {
  return (
    <section id="deployments" className="scroll-mt-16 bg-[#0A0A0A] py-16 sm:py-24">
      <div className="mkt-container">
        <h2 className="mkt-h2">Two ways to run WebPulse.</h2>
        <p className="mkt-lead mt-4 max-w-[65ch] text-[#B3B3AF]">
          Choose who runs the infrastructure, maintains the database and manages your analytics data.
        </p>
        <div className="my-12 grid divide-y divide-white/15 border-y border-white/15 md:grid-cols-2 md:divide-x md:divide-y-0">
          <div className="flex flex-col items-start py-8 md:pr-10">
            <Cloud aria-hidden="true" className="mb-5 size-7" />
            <h3 className="text-2xl font-semibold">WebPulse Cloud</h3>
            <p className="mt-3 text-lg">We manage the infrastructure. You focus on your product.</p>
            <p className="mt-4 max-w-[52ch] text-[#B3B3AF]">
              Start a workspace and add projects without provisioning servers. We host PostgreSQL,
              process events, stream updates and monitor the platform. Your plan sets usage limits.
            </p>
            <p className="my-6 text-sm text-[#B3B3AF]">For indie developers, startups, agencies and product teams.</p>
            <a className="mkt-link mt-auto" href={cloudStart}>
              Start with Cloud <ArrowRight aria-hidden="true" className="size-4" />
            </a>
          </div>
          <div className="flex flex-col items-start py-8 md:pl-10">
            <Server aria-hidden="true" className="mb-5 size-7" />
            <h3 className="text-2xl font-semibold">WebPulse Self-Hosted</h3>
            <p className="mt-3 text-lg">Your infrastructure. Your data. Your control.</p>
            <p className="mt-4 max-w-[52ch] text-[#B3B3AF]">
              Run Community with Docker on your server. Configure your own database, tracking SDK
              and REST API. You control releases and can operate independently of WebPulse hosting.
            </p>
            <p className="my-6 text-sm text-[#B3B3AF]">For developers and teams that need control over data storage and operations.</p>
            <Link className="mkt-link mt-auto" to="/docs/deployment#community">
              Explore Self-Hosting <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
        <table className="w-full table-fixed text-left text-sm text-[#C8C8C4] sm:text-base">
          <caption className="pb-6 text-left text-2xl font-semibold text-white">Cloud vs Self-Hosted</caption>
          <thead>
            <tr>{['Capability', 'Cloud', 'Self-Hosted'].map(label => (
              <th key={label} scope="col" className="pb-4 font-medium text-white">{label}</th>
            ))}</tr>
          </thead>
          <tbody>
            {comparison.map(([label, cloud, self]) => (
              <tr key={label} className="border-t border-white/10 align-top [overflow-wrap:anywhere]">
                <th className="py-4 pr-2 font-medium text-white" scope="row">{label}</th>
                <td className="py-4 pr-2">{cloud}</td>
                <td className="py-4">{self}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-6 max-w-[75ch] text-[#B3B3AF]">
          Both editions share the core analytics experience, tracking SDK and REST API.
          Available features depend on the release and edition.
        </p>
      </div>
    </section>
  );
}
