import { Link } from 'react-router-dom';

export default function FinalCta({ cloudStart }) {
  return (
    <section className="bg-[#0A0A0A] py-16 text-center sm:py-24">
      <div className="mkt-container">
        <h2 className="mkt-h2 text-balance">Analytics without unnecessary complexity.</h2>
        <p className="mkt-lead mt-4 text-[#B3B3AF]">Start with managed Cloud or take control with Self-Hosted.</p>
        <div className="my-8 flex flex-wrap justify-center gap-3">
          <a href={cloudStart} className="mkt-btn mkt-btn-primary mkt-btn-lg">
            Start with Cloud
          </a>
          <Link to="/docs/deployment#community" className="mkt-btn mkt-btn-secondary mkt-btn-lg">
            Deploy Self-Hosted
          </Link>
        </div>
        <p className="text-pretty text-sm text-[#B3B3AF]">
          WebPulse Analytics. Real-time telemetry without visitor tracking cookies, in the cloud or on your infrastructure.
        </p>
      </div>
    </section>
  );
}
