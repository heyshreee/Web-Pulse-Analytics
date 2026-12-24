import { ArrowRight, Play } from 'lucide-react';
import { getCanonicalAppUrl } from '../../utils/urls';

export default function Hero() {
  return (
    <section className="mkt-container text-center pt-16 sm:pt-20 pb-12">
      <h1 className="mkt-h1 text-balance">Understand your traffic, <br className="hidden sm:block" />not your users.</h1>
      <p className="mt-5 mx-auto max-w-[540px] text-base md:text-lg leading-[1.6] text-[#8a8f98]">
        Real-time, cookie-free web analytics in one lightweight script. Track visits, sources and custom events on your own terms.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <a href={getCanonicalAppUrl('v1') + '/register'} className="mkt-btn mkt-btn-primary mkt-btn-lg">
          Start free <ArrowRight size={15} />
        </a>
        <a href="#preview" className="mkt-btn mkt-btn-secondary mkt-btn-lg">
          <Play size={13} /> Live demo
        </a>
      </div>
    </section>
  );
}
