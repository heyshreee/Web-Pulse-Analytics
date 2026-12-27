import { useState } from 'react';
import LiveMap from './LiveMap';
import { DEVICE_BREAKDOWN, TOP_PAGES, TOP_REFERRERS } from './sampleData';

const VIEWS = [
  {
    id: 'traffic',
    title: 'Pages & Routes',
    description:
      'See which pages get the most visits.',
  },
  {
    id: 'acquisition',
    title: 'Referrers & UTMs',
    description:
      'Compare referrals, search traffic and campaigns.',
  },
  {
    id: 'devices',
    title: 'Devices & Browsers',
    description:
      'Check which browsers and screen sizes to test.',
  },
  {
    id: 'geography',
    title: 'Geography',
    description:
      'See approximate locations without asking visitors for GPS access.',
  },
];

export default function Capabilities() {
  const [active, setActive] = useState('traffic');

  return (
    <section id="capabilities" className="py-20 sm:py-24 bg-[#0E0E11]">
      <div className="mkt-container">
        <div className="max-w-xl">
          <h2 className="mkt-h2">Traffic reports</h2>
          <p className="mkt-lead mt-4 max-w-[54ch] text-[#B3B3AF]">
            Explore sample traffic by page, source, device or location.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div
            role="tablist"
            aria-label="Analytics capability views"
            className="self-start divide-y divide-white/10 lg:col-span-5"
          >
            {VIEWS.map((view) => {
              const selected = active === view.id;
              return (
                <button
                  key={view.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActive(view.id)}
                  className={`w-full py-4 text-left transition-colors ${
                    selected
                      ? 'text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-lg font-medium">
                      {view.title}
                    </span>
                    {selected && (
                      <span aria-hidden="true">→</span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#B3B3AF]">
                    {view.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7" role="tabpanel">
            {active === 'traffic' && (
              <div className="landing-glass p-5 sm:p-6" data-ui="">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
                  <h3 className="text-lg font-medium">
                    Top pages
                  </h3>
                  <code className="font-mono text-[13px] text-[#8A8F98]">
                    GET /api/v1/analytics/*
                  </code>
                </div>
                <div className="mt-4 divide-y divide-white/[0.08]">
                  {TOP_PAGES.map((row) => (
                    <div
                      key={row.path}
                      className="grid grid-cols-12 items-center gap-3 py-3.5 text-[13px]"
                    >
                      <code className="col-span-5 truncate font-mono text-[#FFFFFF]">
                        {row.path}
                      </code>
                      <span className="col-span-4 text-[#8A8F98]">{row.trend}</span>
                      <span className="col-span-3 text-right font-semibold metric-num text-[#FFFFFF]">
                        {row.views}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {active === 'acquisition' && (
              <div className="landing-glass p-5 sm:p-6" data-ui="">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
                  <h3 className="text-lg font-medium">
                    Referrer &amp; UTM attribution
                  </h3>
                  <span className="text-[13px] text-[#8A8F98]">Illustrative sample</span>
                </div>
                <div className="mt-4 space-y-4">
                  {TOP_REFERRERS.map((ref) => (
                    <div key={ref.source} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="text-[#FFFFFF]">{ref.source}</span>
                        <span className="metric-num text-[#B3B3AF]">
                          {ref.visitors} · {ref.pct}%
                        </span>
                      </div>
                      <div className="h-[4px] bg-white/[0.08]">
                        <div
                          className="h-full bg-[#FFFFFF]"
                          style={{ width: `${ref.pct * 2.5}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {active === 'devices' && (
              <div className="landing-glass p-5 sm:p-6" data-ui="">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
                  <h3 className="text-lg font-medium">
                    Environment &amp; viewport share
                  </h3>
                  <span className="text-[13px] text-[#8A8F98]">User-Agent + Viewport</span>
                </div>
                <div className="mt-5 space-y-4">
                  {DEVICE_BREAKDOWN.map((dev) => (
                    <div key={dev.label} className="bg-[#0E0E11] p-4">
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="text-base font-medium text-[#FFFFFF]">{dev.label}</span>
                        <span className="text-base font-semibold metric-num text-[#FFFFFF]">
                          {dev.share}%
                        </span>
                      </div>
                      <div className="mt-2.5 h-[4px] bg-white/[0.08]">
                        <div
                          className="h-full bg-[#FFFFFF]"
                          style={{ width: `${dev.share}%` }}
                        />
                      </div>
                      <p className="mt-2.5 text-[13px] text-[#B3B3AF]">{dev.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {active === 'geography' && <LiveMap />}
          </div>
        </div>
      </div>
    </section>
  );
}
