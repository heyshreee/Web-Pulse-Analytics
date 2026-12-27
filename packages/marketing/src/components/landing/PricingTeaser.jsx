import useCommerce from '../../utils/useCommerce';
import { Link } from 'react-router-dom';
import { REPO_URL } from '../marketing/MarketingFooter';
import { individualPlans, formatINR, getPlanById } from '../../data/plans';

const getLimit = (plan, label) =>
  plan.limits?.find((item) => item.label === label)?.value ?? '-';

export default function PricingTeaser() {
  const { billing } = useCommerce();
  const pro = getPlanById('pro');
  return (
    <section id="pricing" className="py-20 sm:py-24">
      <div className="mkt-container">
        <h2 className="mkt-h2">Hosting costs</h2>
        <div className="landing-glass edition-pricing mt-10">
          <article>
            <h3 className="mkt-h3">Self-Hosted</h3>
            <p><strong className="metric-num">$0</strong> / forever</p>
            <ul>
              <li>Run on your own infrastructure</li>
              <li>Store events in your PostgreSQL database</li>
              <li>Manage upgrades and hosting costs</li>
            </ul>
            <a href={REPO_URL} className="mkt-btn mkt-btn-secondary mkt-btn-md">View on GitHub</a>
          </article>
          <article>
            <h3 className="mkt-h3">Cloud Pro</h3>
            <p><strong className="metric-num">{formatINR(pro.amount)}</strong> / month</p>
            <ul>
              <li>Managed hosting and updates</li>
              <li>{getLimit(pro, 'Tracked events / month')} events per month</li>
              <li>{getLimit(pro, 'Data retention')} data retention</li>
            </ul>
            <Link to={billing ? '/register?plan=pro' : '/register'} className="mkt-btn mkt-btn-primary mkt-btn-md">
              {billing ? pro.cta : 'Start free on Nano'}
            </Link>
          </article>
        </div>
        <div className="mt-5 flex flex-wrap justify-between gap-3 text-sm text-[#8A8F98]">
          <span>{billing ? 'Paid orders do not auto-renew.' : 'Paid checkout is currently unavailable. Paid orders do not auto-renew.'}</span>
          <Link to="/pricing" className="mkt-link">Compare editions</Link>
        </div>
        <details className="mt-6">
          <summary className="cursor-pointer text-sm">All managed Cloud plans</summary>
        <div className="mt-12 grid grid-cols-1 gap-px rounded-lg overflow-hidden border border-white/[0.08] bg-white/[0.08] md:grid-cols-2 lg:grid-cols-4">
          {individualPlans.map((plan) => {
            const featured = plan.kind === 'primary';
            return (
              <div
                key={plan.id}
                className={`flex flex-col justify-between p-6 ${
                  featured ? 'bg-[#141418]' : 'bg-[#0E0E11]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="mkt-h3 text-[#FFFFFF]">{plan.name}</h3>
                    {featured && (
                      <span className="text-[13px] text-[#a5afff]">
                        Cloud Pro
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="text-4xl font-mono font-medium metric-num text-[#FFFFFF]">
                      {formatINR(plan.amount)}
                    </span>
                    <span className="text-sm text-[#8A8F98]">/ month</span>
                  </div>

                  <p className="mt-2.5 min-h-[2.75rem] text-sm text-[#B3B3AF]">
                    {plan.description}
                  </p>

                  <dl data-ui="" className="mt-5 grid grid-cols-2 gap-y-2.5 bg-[#080808] p-4 text-sm">
                    <dt className="text-[#8A8F98]">Events / mo</dt>
                    <dd className="text-right metric-num text-[#FFFFFF]">
                      {getLimit(plan, 'Tracked events / month')}
                    </dd>
                    <dt className="text-[#8A8F98]">Projects</dt>
                    <dd className="text-right metric-num text-[#FFFFFF]">
                      {getLimit(plan, 'Projects')}
                    </dd>
                    <dt className="text-[#8A8F98]">Retention</dt>
                    <dd className="text-right text-[#FFFFFF]">
                      {getLimit(plan, 'Data retention')}
                    </dd>
                    <dt className="text-[#8A8F98]">Refresh</dt>
                    <dd className="text-right text-[#FFFFFF]">
                      {getLimit(plan, 'Dashboard refresh interval')}
                    </dd>
                  </dl>

                  <ul className="mt-5 space-y-2 text-sm text-[#EDEDEF]">
                    {plan.features.slice(0, 4).map((feat) => (
                      <li key={feat}>{feat}</li>
                    ))}
                  </ul>
                </div>

                <Link
                  to={billing ? `/register?plan=${plan.id}` : '/pricing'}
                  className={`mkt-btn mkt-btn-md mt-7 w-full text-center ${
                    featured ? 'mkt-btn-primary' : 'mkt-btn-secondary'
                  }`}
                >
                  {billing ? plan.cta : 'Compare editions'}
                </Link>
              </div>
            );
          })}
        </div>

        </details>
      </div>
    </section>
  );
}
