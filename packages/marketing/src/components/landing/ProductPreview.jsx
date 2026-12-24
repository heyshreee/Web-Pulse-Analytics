import { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, Pause, Play } from 'lucide-react';
import {
  PREVIEW_RANGES,
  TOP_PAGES,
  TOP_REFERRERS,
  SAMPLE_REGIONS,
  SAMPLE_STREAMS,
  SAMPLE_PAYLOAD,
} from './sampleData';
import './ProductPreview.css';

function Trend({ series, step }) {
  const ref = useRef(null);
  const [hover, select] = useState(null);
  const point = hover ?? (step === null ? null : step % series.length);
  const peak = Math.max(...series.map((v) => v.views));
  const coords = useMemo(
    () => series.map(({ views }, i) => [i / (series.length - 1), 1 - (views / peak) * 0.88]),
    [series, peak],
  );
  useEffect(() => {
    const canvas = ref.current;
    const draw = () => {
      const { width: w, height: h } = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      const ctx = canvas.getContext('2d');
      ctx.scale(ratio, ratio);
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (i * h) / 4 + 0.5);
        ctx.lineTo(w, (i * h) / 4 + 0.5);
        ctx.stroke();
      }
      const path = new Path2D();
      coords.forEach(([x, y], i) => {
        if (!i) {
          path.moveTo(0, y * h);
          return;
        }
        const [px, py] = coords[i - 1];
        const mid = ((x + px) * w) / 2;
        path.bezierCurveTo(mid, py * h, mid, y * h, x * w, y * h);
      });
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#5e6ad2';
      ctx.stroke(path);
      path.lineTo(w, h);
      path.lineTo(0, h);
      const fill = ctx.createLinearGradient(0, 0, 0, h);
      fill.addColorStop(0, 'rgba(94,106,210,.16)');
      fill.addColorStop(1, 'rgba(94,106,210,0)');
      ctx.fillStyle = fill;
      ctx.fill(path);
    };
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [coords]);
  return (
    <div
      className="trend"
      onPointerLeave={() => select(null)}
      onBlur={() => select(null)}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        select(
          Math.max(
            0,
            Math.min(
              series.length - 1,
              Math.round(((e.clientX - box.left) / box.width) * (series.length - 1)),
            ),
          ),
        );
      }}
    >
      <canvas ref={ref} aria-hidden="true" />
      {series.map(({ label, views }, i) => (
        <button
          key={label}
          aria-label={label + ', ' + views + ' views'}
          onFocus={() => select(i)}
          onClick={() => select(i)}
          style={{ left: coords[i][0] * 100 + '%', top: coords[i][1] * 100 + '%' }}
        />
      ))}
      {point !== null && (
        <div className="cross" style={{ left: coords[point][0] * 100 + '%' }}>
          <i style={{ top: coords[point][1] * 100 + '%' }} />
          <output style={{ [coords[point][0] > 0.5 ? 'right' : 'left']: 7 }}>
            {series[point].label} · {series[point].views.toLocaleString('en-US')} views
          </output>
        </div>
      )}
      <div className="ticks">
        {series.map(({ label }) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </div>
  );
}

function Rankings({ tab, current }) {
  const views = Number(current.kpis[1].value.replaceAll(',', ''));
  const visitors = Number(current.kpis[2].value.replaceAll(',', ''));
  const rows =
    tab === 'Pages'
      ? TOP_PAGES.map((p) => [p.path, (Number(p.views.replace(',', '')) * views) / 4820])
      : tab === 'Sources'
        ? TOP_REFERRERS.map((r) => [r.source, (Number(r.visitors) * visitors) / 1940])
        : SAMPLE_REGIONS.map((r) => [r.country, (Number(r.visitors) * visitors) / 1940]);

  return rows.map(([name, count]) => (
    <div className="tour-rank" key={name}>
      <span>{name}</span>
      <span>
        {Math.round(count).toLocaleString('en-US')} {tab === 'Pages' ? 'views' : 'visitors'}
      </span>
      <div style={{ width: (100 * count) / rows[0][1] + '%' }} />
    </div>
  ));
}

const regions = ['maa1', 'fra1', 'sfo1', 'iad1', 'sin1', 'iad1'];
const examples = {
  '24h': [
    ['1,940', '+12%'],
    ['412 ms', '−26 ms'],
    ['34.2%', '−1.8 pp'],
  ],
  '7d': [
    ['12,680', '+9%'],
    ['439 ms', '−12 ms'],
    ['36.1%', '+0.3 pp'],
  ],
  '30d': [
    ['51,920', '+18%'],
    ['458 ms', '−42 ms'],
    ['35.8%', '−1.2 pp'],
  ],
};
const reports = ['Activity', 'Pages', 'Sources', 'Regions'];
export default function ProductPreview() {
  const [range, setRange] = useState('24h');
  const [tab, setTab] = useState('Activity');
  const [event, choose] = useState(null);
  const frame = useRef(null);
  const [playing, play] = useState(
    () => globalThis.matchMedia?.('(prefers-reduced-motion: no-preference)').matches ?? false,
  );
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);
  const [payload, show] = useState(false);
  const current = PREVIEW_RANGES[range];
  const running = playing && visible;

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pause = () => play(false);
    let inView = false;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    });
    observer.observe(frame.current);
    media.addEventListener('change', pause);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', pause);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setStep((value) => value + 1), 1800);
    return () => clearInterval(id);
  }, [running]);

  const activeReport = playing ? reports[Math.floor(step / 4) % reports.length] : tab;
  const rows = Array.from(
    { length: 5 },
    (_, i) => (i + SAMPLE_STREAMS.length - (step % SAMPLE_STREAMS.length)) % SAMPLE_STREAMS.length,
  );
  function stopTour() {
    setTab(activeReport);
    play(false);
  }
  return (
    <section
      id="preview"
      className="mkt-container pb-20 scroll-mt-20"
      aria-label="Interactive dashboard preview"
    >
      <div className="tour" ref={frame} data-running={running}>
        <div className="tour-head">
          <div className="flex items-center gap-2">
            <Globe size={15} /> webpulseanalytics.tech{' '}
            <span className="hidden sm:inline text-[#8a8f98]">/ production</span>
          </div>
          <span className="text-[#8a8f98]">Sample data</span>
          <button
            className="flex gap-2 items-center"
            onClick={() => {
              if (playing) return stopTour();
              setStep(0);
              choose(null);
              show(false);
              play(true);
            }}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? 'Pause tour' : 'Play tour'}
          </button>
          <div className="ranges" role="group" aria-label="Preview time range">
            {Object.keys(examples).map((r) => (
              <button
                key={r}
                aria-pressed={r === range}
                onClick={() => {
                  stopTour();
                  setRange(r);
                }}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className="tour-metrics">
          {['Unique visitors', 'Load time (p95)', 'Bounce rate'].map((label, i) => (
            <div key={label}>
              {label}
              <div>
                <strong>{examples[range][i][0]}</strong> <small>{examples[range][i][1]}</small>
              </div>
            </div>
          ))}
        </div>
        <div className="tour-panels" onFocus={stopTour} onPointerDown={stopTour}>
          <div>
            <div className="flex justify-between items-center">
              <h2>Traffic momentum</h2>
              <span>
                <b className="font-mono text-white">{current.kpis[1].value}</b> views
              </span>
            </div>
            <Trend key={range} series={current.series} step={running ? step : null} />
          </div>
          <div>
            <div className="flex justify-between" role="group" aria-label="Explore sample reports">
              {reports.map((t) => (
                <button
                  key={t}
                  aria-pressed={t === activeReport}
                  onClick={() => {
                    play(false);
                    setTab(t);
                    show(false);
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
            {activeReport === 'Activity' ? (
              <>
                {payload ? (
                  <div role="tabpanel" className="mt-4">
                    <pre className="overflow-auto text-xs">{SAMPLE_PAYLOAD}</pre>Headers: Content-Type
                  </div>
                ) : (
                  <div role="tabpanel">
                    {rows.map((i) => {
                      const row = SAMPLE_STREAMS[i];
                      return (
                        <button
                          key={row.id}
                          className="tour-row mkt-feed-item"
                          onClick={() => {
                            play(false);
                            choose(row);
                          }}
                        >
                          <code>{row.path}</code>
                          <span>{regions[i]}</span>
                          <span>{row.latency}</span>
                        </button>
                      );
                    })}
                    {event && (
                      <div>
                        {event.city} · {event.device} · {event.referrer}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <Rankings key={activeReport} tab={activeReport} current={current} />
            )}
          </div>
        </div>
        <div className="tour-head border-t border-white/[0.08]">
          <span>Compared with the previous period</span>
          <div role="tablist" aria-label="Ingestion probe" className="flex gap-4 sm:ml-auto">
            {['Live event feed', 'POST /track/events'].map((name, i) => (
              <button
                key={name}
                role="tab"
                aria-selected={activeReport === 'Activity' && payload === Boolean(i)}
                onClick={() => {
                  play(false);
                  setTab('Activity');
                  show(Boolean(i));
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
