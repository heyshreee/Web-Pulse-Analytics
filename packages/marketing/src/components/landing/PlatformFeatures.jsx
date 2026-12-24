import { API_DOMAIN, TRACKER_URL } from '../../utils/urls';
import { PREVIEW_RANGES, SAMPLE_STREAMS } from './sampleData';

export default function PlatformFeatures() {
  return (
    <section id="features" className="py-20 sm:py-24">
      <div className="mkt-container">
        <h2 className="mkt-h2">From page load to dashboard</h2>
        <div className="mt-10 grid md:grid-cols-12 gap-px rounded-lg overflow-hidden bg-white/[0.08] border border-white/[0.08]">
          <article className="md:col-span-7 bg-[#0e0e11] p-7">
            <h3 className="mkt-h3">Zero-cookie tracking</h3>
            <p className="mkt-body mt-2">
              Load the tracker with one deferred script. It writes no visitor cookies or local storage keys.
            </p>
            <pre className="mt-6 p-4 bg-[#09090b] overflow-auto text-[13px]">{`<script defer
  src="${TRACKER_URL}"
  data-api="${API_DOMAIN}/api/v1"
  data-site="YOUR_TRACKING_ID"></script>`}</pre>
          </article>
          <article className="md:col-span-5 bg-[#0e0e11] p-7">
            <h3 className="mkt-h3">Edge ingestion</h3>
            <p className="mkt-body mt-2">Sample latency by point of presence</p>
            <dl className="mt-4 font-mono text-xs divide-y divide-white/[0.08]">
              {SAMPLE_STREAMS.slice(0, 5).map((row) => (
                <div key={row.id} className="flex justify-between py-1.5">
                  <dt>{row.pop}</dt>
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
            <div className="mt-5 flex flex-wrap gap-2">
              <a href="/self-hosted" className="edition-link">Self-hosted</a>
              <a href="/cloud" className="edition-link">Managed Cloud</a>
            </div>
          </article>
          <article className="md:col-span-7 bg-[#0e0e11] p-7">
            <h3 className="mkt-h3">Event counts</h3>
            <p className="mkt-body mt-2">Sample traffic over the last 24 hours</p>
            <dl className="event-counts mt-5">
              {PREVIEW_RANGES['24h'].kpis.slice(1).map(({ label, value }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className="metric-num">{value}</dd>
                </div>
              ))}
            </dl>
          </article>
        </div>
      </div>
    </section>
  );
}
