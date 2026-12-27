import { ArrowRight } from 'lucide-react';
import { getCanonicalAppUrl } from '../../utils/urls';

export default function FinalCta() {
  const v1Url = getCanonicalAppUrl('v1');

  return (
    <section className="py-20 sm:py-24 bg-[#09090B]">
      <div className="mkt-container">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-8">
            <h2 className="mkt-h2">
              Start free on Nano
            </h2>
            <p className="mkt-lead mt-4 max-w-[52ch] text-[#B3B3AF]">
              Add the tracker to your site and refresh the page to see your first visit. No credit card required.
            </p>
          </div>

          <div className="flex flex-wrap gap-5 lg:col-span-4 items-center lg:justify-end">
            <a
              href={`${v1Url}/register`}
              className="mkt-btn mkt-btn-primary mkt-btn-lg"
            >
              Create free account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a href="#preview" className="mkt-link">View demo</a>
          </div>
        </div>
      </div>
    </section>
  );
}
