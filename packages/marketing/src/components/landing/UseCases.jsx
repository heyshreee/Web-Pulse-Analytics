import { documentationUrl } from '@webpulse/utilities';
import { Link } from 'react-router-dom';

const USE_CASES = [
  {
    audience: 'Solo developers',
    headline: 'Launch traffic',
    body: 'See which referring sites bring visitors to your launch page and where they go next.',
    link: '/features',
    linkLabel: 'Explore workspace features',
  },
  {
    audience: 'Product teams',
    headline: 'Signups across sites',
    body: 'Assign separate Tracking IDs per environment, restrict hostnames with allowed_origins, and collaborate across Pro or Max seats.',
    link: '/integrations',
    linkLabel: 'View framework guides',
  },
  {
    audience: 'Open-source maintainers',
    headline: 'Documentation visits',
    body: 'Inspect top documentation routes, embed hit counters via GET /api/v1/analytics/count, and publish read-only share links on paid plans.',
    link: documentationUrl(),
    linkLabel: 'Read integration docs',
  },
  {
    audience: 'Agencies',
    headline: 'Client reports',
    body: 'Keep client sites separate with a dedicated tracking key and report for each property.',
    link: '/pricing',
    linkLabel: 'Compare project quotas',
  },
];

export default function UseCases() {
  return (
    <section id="use-cases" className="py-20 sm:py-24 bg-[#09090B]">
      <div className="mkt-container">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="mkt-h2">What teams track</h2>
          </div>

          <div className="divide-y divide-white/15 lg:col-span-8">
            {USE_CASES.map((item) => (
              <article
                key={item.audience}
                className="grid grid-cols-1 gap-5 py-7 first:pt-0 md:grid-cols-12 md:items-start"
              >
                <div className="md:col-span-5">
                  <p className="text-sm text-neutral-400">{item.audience}</p>
                  <h3 className="mkt-h3 mt-2">{item.headline}</h3>
                </div>

                <div className="md:col-span-7">
                  <p className="mkt-body max-w-[52ch] text-[#B3B3AF]">{item.body}</p>
                  <div className="mt-4">
                    <Link to={item.link} className="mkt-link">
                      {item.linkLabel}
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
