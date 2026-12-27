import { ArrowRight, Play } from 'lucide-react';
import { getCanonicalAppUrl } from '../../utils/urls';

import SolarSmoke from './SolarSmoke';
import './Hero.css';

export default function Hero() {
  return (
    <section className="orbit-hero mkt-container text-center">
      <SolarSmoke />
      <h1 className="mkt-h1 text-balance">Understand your traffic, <br /><span>not your users.</span></h1>
      <p className="mt-5 mx-auto max-w-[480px] text-balance text-base leading-relaxed text-[#ccc]">
        Track visits, traffic sources and custom events in real time with one lightweight, cookie-free script.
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
