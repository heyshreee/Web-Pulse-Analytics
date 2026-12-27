import { useState } from 'react';
import { SAMPLE_STREAMS } from './sampleData';

export default function PlatformFeatures() {
  const [visit, setVisit] = useState(SAMPLE_STREAMS[0]);
  return (
    <section id="features" className="py-20 sm:py-24">
      <div className="mkt-container">
        <h2 className="mkt-h2">From page load to dashboard</h2>
        <p className="mkt-lead mt-4">
          The tracker sends a page view without writing cookies or using local storage.
        </p>
        <div className="landing-glass mt-10 grid md:grid-cols-2">
          <div className="p-5 sm:p-8" role="group" aria-label="Sample page views">
            <h3 className="mb-4 text-base font-medium">Sample page views</h3>
            {SAMPLE_STREAMS.map(row => (
              <button
                key={row.id}
                type="button"
                aria-pressed={row === visit}
                onClick={() => setVisit(row)}
                className="visit-row"
              >
                <time>{row.time}</time>
                <span>{row.path}</span>
                <span aria-hidden="true">{row === visit && '→'}</span>
              </button>
            ))}
          </div>
          <div className="visit-detail p-5 sm:p-8" aria-live="polite" aria-atomic="true">
            <h3 className="mkt-h3 break-words">{visit.path}</h3>
            <dl className="mt-6">
              {[
                ['Referrer', visit.referrer],
                ['Location', visit.city + ', ' + visit.country],
                ['Device', visit.device],
                ['Region', visit.pop],
                ['Ingestion time', visit.latency],
                ['HTTP status', visit.status],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 py-2">
                  <dt className="text-neutral-400">{label}</dt>
                  <dd className="text-right">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
