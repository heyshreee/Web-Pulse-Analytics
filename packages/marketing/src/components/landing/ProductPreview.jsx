import { useEffect, useMemo, useRef, useState } from 'react';
import DemoGlobe from './DemoGlobe';
import { Activity, BookOpen, CreditCard, Folder, KeyRound, LayoutDashboard, MousePointer2, Pause, Play } from 'lucide-react';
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
          tabIndex={i === 0 || i === point ? 0 : -1}
          onKeyDown={e => {
            if (e.key === 'ArrowRight') e.currentTarget.nextElementSibling?.closest('button')?.focus();
            if (e.key === 'ArrowLeft') e.currentTarget.previousElementSibling?.closest('button')?.focus();
          }}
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
        {series.filter((_, i) => series.length <= 8 || i % 6 === 0 || i === series.length - 1).map(({ label }) => (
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

const rangeKeys = ['Live', '24h', '7d', '30d'];
const number = n => n.toLocaleString('en-US');
const count = kpi => Number(kpi.value.replaceAll(',', ''));
const demoRanges = {
  ...PREVIEW_RANGES,
  Live: { kpis: ['38', '164', '63', '18'].map(value => ({ value })) },
};

// Distribute the sample totals over the same bucket counts as the V1 charts.
function seriesFor(range) {
  if (range === '7d') return demoRanges[range].series;
  const size = range === '24h' ? 24 : 30;
  const weights = Array.from({ length: size }, (_, i) =>
    3 + i / 6 + Math.sin(i * 0.54) + 0.75 * Math.cos(i * 1.45));
  const sum = weights.reduce((a, b) => a + b);
  let total = 0;
  let previous = 0;
  return weights.map((weight, i) => {
    total += weight;
    const cumulative = Math.round(total / sum * count(demoRanges[range].kpis[1]));
    const views = cumulative - previous;
    previous = cumulative;
    const label = i === size - 1 ? 'Now' : range === 'Live' ? (size - i - 1) + 'm ago'
      : range === '24h' ? String(i).padStart(2, '0') + ':00' : 'Day ' + (i + 1);
    return { label, views };
  });
}

function DemoPointer({ frame, target, step }) {
  const pointer = useRef(null);
  useEffect(() => {
    const container = frame.current;
    const destination = container.querySelector(target);
    if (!destination) return;
    function position() {
      const box = container.getBoundingClientRect();
      const rect = destination.getBoundingClientRect();
      pointer.current.style.transform = `translate(${rect.left - box.left + rect.width * .55}px, ${rect.top - box.top + rect.height * .6}px)`;
    }
    const resize = new ResizeObserver(position);
    resize.observe(container);
    const timer = setTimeout(position, 185);
    return () => { clearTimeout(timer); resize.disconnect(); };
  }, [frame, target, step]);
  return <span className="demo-pointer" ref={pointer} aria-hidden="true">
    <MousePointer2 size={24} stroke="#09090b" fill="white" />
  </span>;
}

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
  const current = demoRanges[range];
  const series = useMemo(() => {
    const points = seriesFor(range);
    return points.map((item, index) => index === points.length - 1 ? { ...item, views: item.views + step } : item);
  }, [range, step]);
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
    const id = setInterval(() => setStep(value => value + 1), 1800);
    return () => clearInterval(id);
  }, [running]);

  const phase = step % 8;
  const nextRange = rangeKeys[(rangeKeys.indexOf(range) + 1) % rangeKeys.length];
  const activeReport = playing ? (phase === 5 ? 'Sources' : 'Activity') : tab;
  useEffect(() => {
    if (!running || phase !== 7) return;
    const timer = setTimeout(() => setRange(nextRange), 950);
    return () => clearTimeout(timer);
  }, [running, phase, nextRange]);
  const target = ['.cross i', '.cross i', '.demo-globe', '.tour-row', '[data-report="Sources"]',
    '[data-report="Activity"]', '.tour-row', `[data-range="${nextRange}"]`][phase];
  const rows = Array.from(
    { length: 5 },
    (_, i) => (i + SAMPLE_STREAMS.length - (step % SAMPLE_STREAMS.length)) % SAMPLE_STREAMS.length,
  );
  const newest = SAMPLE_STREAMS[rows[0]];
  const views = count(current.kpis[1]) + step;
  const metrics = [
    ['Live visitors', 38 + Math.floor(step / 3), 'Active now'],
    ['Events tracked', views + count(current.kpis[3]), range],
    ['Unique sessions', count(current.kpis[2]) + Math.floor(step / 3), range],
    ['Capacity', 142660 + step, '/ 1M'],
  ];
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
          <div className="flex items-center gap-2"><Activity size={17} color="#5e6ad2" />WebPulse</div>
          <span className="inline-flex items-center gap-2 text-[#8a8f98]"><span className="mkt-live-dot" aria-hidden="true" />Sample data</span>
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
        </div>
        <div className="demo-layout">
          <div className="demo-rail">
            <small>Workspace</small>
            <span><LayoutDashboard /> Dashboard</span>
            <a href="/features"><Folder /> Projects</a>
            <button onClick={() => { stopTour(); setTab('Activity'); show(false);
              frame.current.querySelector('.demo-feed').scrollIntoView({block: 'center'}); }}>
              <Activity /> Activity Log
            </button>
            <a href="/api"><KeyRound /> API Keys</a>
            <a href="/pricing"><CreditCard /> Billing</a>
            <small>Pinned domains</small>
            <span>webpulseanalytics.tech</span>
            <a href="/pricing">Manage plan</a>
            <a href="https://www.docs.webpulseanalytics.tech/"><BookOpen /> Help &amp; Docs</a>
          </div>
          <div className="demo-main">
          <div className="demo-controls">
            <h2>Global Insights</h2>
          <div className="ranges" role="group" aria-label="Preview time range">
            {rangeKeys.map((r) => (
              <button
                key={r}
                data-range={r}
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
          {metrics.map(([label, value, detail]) => (
            <div key={label}>
              {label}
              <div>
                <strong>{number(value)}</strong> <small>{detail}</small>
              </div>
            </div>
          ))}
        </div>
        <div className="tour-panels" onFocus={stopTour} onPointerDown={stopTour}>
          <div>
            <div className="flex justify-between items-center">
              <h2>Traffic momentum</h2>
              <span>
                <b className="font-mono text-white">{number(views)}</b> views
              </span>
            </div>
            <Trend key={range} series={series} step={running ? step : null} />
          </div>
          <div>
            <div className="flex justify-between"><h2>Live geography</h2><span>{newest.city}</span></div>
            <DemoGlobe city={newest.city} running={running} />
          </div>
        </div>
        <div className="tour-panels demo-feed" onFocus={stopTour} onPointerDown={stopTour}>
          <div>
            <h2>Recent activity</h2>
            <div className="flex justify-between" role="group" aria-label="Explore sample reports">
              {reports.map((t) => (
                <button
                  key={t}
                  data-report={t}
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
                          key={row.id + (i === rows[0] ? step : 0)}
                          className="tour-row mkt-feed-item"
                          onClick={() => {
                            play(false);
                            choose(row);
                          }}
                        >
                          <code>{row.path}</code>
                          <span>{row.pop}</span>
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
          <div>
            <h2>Top ingress sources</h2>
            <Rankings tab="Sources" current={current} />
          </div>
        </div>
          </div>
        </div>
        {running && <DemoPointer frame={frame} target={target} step={step} />}
        <div className="tour-head border-t border-white/[0.08]">
          <span>Simulated traffic</span>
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
