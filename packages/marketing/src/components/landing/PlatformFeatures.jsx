import { API_DOMAIN, TRACKER_URL } from '../../utils/urls';
import { SAMPLE_STREAMS } from './sampleData';

export default function PlatformFeatures() {
  return (
    <section id="features" className="py-20 sm:py-24">
      <div className="mkt-container">
        <h2 className="mkt-h2">From page load to dashboard</h2>
        <div className="mt-10 grid md:grid-cols-12 gap-px rounded-lg overflow-hidden bg-white/[0.08] border border-white/[0.08]">
          <article className="md:col-span-7 bg-[#0e0e11] p-7">
            <h3 className="mkt-h3">Cookie-free tracking</h3>
            <p className="mkt-body mt-2">
              Load the tracker alongside your site. No visitor cookies or local storage required.
            </p>
            <pre className="mt-6 p-4 bg-[#09090b] overflow-auto text-[13px]">{`<script defer
  src="${TRACKER_URL}"
  data-api="${API_DOMAIN}/api/v1"
  data-site="YOUR_TRACKING_ID"></script>`}</pre>
          </article>
          <article className="md:col-span-5 bg-[#0e0e11] p-7">
            <h3 className="mkt-h3">Event delivery</h3>
            <p className="mkt-body mt-2">Sample ingestion times by route</p>
            <dl className="mt-4 font-mono text-xs divide-y divide-white/[0.08]">
              {SAMPLE_STREAMS.slice(0, 3).map((row) => (
                <div key={row.id} className="flex justify-between py-2">
                  <dt>{row.path}</dt>
                  <dd>{row.latency}</dd>
                </div>
              ))}
            </dl>
          </article>
          <article className="md:col-span-5 bg-[#0e0e11] p-7">
            <h3 className="mkt-h3">Choose where data lives</h3>
            <p className="mkt-body mt-2">
              Manage your own PostgreSQL database or let WebPulse handle hosting and upgrades.
            </p>
            <a href="#deployments" className="mt-5 mkt-link">
              Compare hosting options →
            </a>
          </article>
          <article className="md:col-span-7 bg-[#0e0e11] p-7">
            <h3 className="mkt-h3">Follow a conversion</h3>
            <p className="mkt-body mt-2">
              Connect a referral to a page view and the action that matters to your team.
            </p>
            <p className="mt-5 font-mono text-xs text-[#ededef] break-words">
              github.com → /pricing → signup_click
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}
