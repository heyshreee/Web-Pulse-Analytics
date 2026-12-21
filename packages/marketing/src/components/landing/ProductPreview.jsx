import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowRight, ChartNoAxesCombined, Globe, MousePointer2, Pause, Play, Radio, Monitor, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PREVIEW_RANGES, TOP_PAGES, TOP_REFERRERS, SAMPLE_REGIONS, SAMPLE_STREAMS } from './sampleData';

import './ProductPreview.css';

function ChartSvg({ series, point, onPoint, primary = 'views', secondary = 'visitors', compare = true }) {
  const width = 760;
  const height = 220;
  const padX = 12;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const maxViews = Math.max(...series.map((d) => Math.max(d.views, compare ? d.visitors : 0)), 1);

  const points = series.map((d, idx) => {
    const x = series.length === 1 ? padX : padX + (idx / (series.length - 1)) * plotW;
    const yViews = padTop + plotH - (d.views / maxViews) * plotH;
    const yVisitors = padTop + plotH - (d.visitors / maxViews) * plotH;
    return { ...d, x, yViews, yVisitors };
  });

  const viewsPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yViews.toFixed(1)}`)
    .join(' ');
  const visitorsPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yVisitors.toFixed(1)}`)
    .join(' ');
  const areaPath = `${viewsPath} L ${points[points.length - 1].x.toFixed(1)} ${(
    padTop + plotH
  ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  return (
    <div className="tour-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full" preserveAspectRatio="none"
        role="img"
        aria-label={`Sample ${primary} over time${compare ? ' and ' + secondary : ''}`}
      >
        <defs>
          <linearGradient id="noirWhiteFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75, 1].map((t) => {
          const y = padTop + plotH * (1 - t);
          return (
            <line
              key={t}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="rgba(255,255,255,0.08)"
              strokeDasharray="3 4"
            />
          );
        })}

        <path d={areaPath} fill="url(#noirWhiteFill)" />
        <path
          d={visitorsPath} visibility={compare ? 'visible' : 'hidden'}
          fill="none"
          stroke="rgba(245,245,244,0.45)"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <path d={viewsPath} fill="none" stroke="#FFFFFF" strokeWidth="2" />

        {points.map((p) => (
          <circle key={p.label} cx={p.x} cy={p.yViews} r="3.2" fill="#FFFFFF" />
        ))}
      </svg>
      {points.map((p, i) => (
        <button key={p.label} type="button" data-step={'point-' + i}
          className="tour-point" style={{ left: (100 * p.x / width) + '%', top: (100 * p.yViews / height) + '%' }}
          onClick={() => onPoint(i)} onPointerMove={e => { if (e.pointerType === 'mouse' && point !== i) onPoint(i); }}
          aria-label={p.label + ', ' + p.views + ' ' + primary + (compare ? ', ' + p.visitors + ' ' + secondary : '')}
          aria-pressed={point === i}>
          {point === i && (
            <span className="tour-tip" style={{ left: i < 2 ? 0 : 'auto', right: i >= points.length - 2 ? 0 : 'auto' }}>
              {p.label} · {p.views.toLocaleString('en-US')} {primary}
              {compare && <><br />{p.visitors.toLocaleString('en-US')} {secondary}</>}
            </span>
          )}
        </button>
      ))}
      <div className="tour-axis">{points.map(p => <span key={p.label}>{p.label}</span>)}</div>
    </div>
  );
}

const stableSteps = [
  ['7d', 'range', '7d'],
  ['point-3', 'point', 3],
  ['Pages', 'tab', 'Pages'],
  ['Sources', 'tab', 'Sources'],
  ['30d', 'range', '30d'],
  ['Regions', 'tab', 'Regions'],
  ['24h', 'range', '24h'],
  ['Activity', 'tab', 'Activity'],
  ['event-1', 'event', 1],
];

const betaSteps = [
  ['7d', 'range', '7d'],
  ['compare', 'compare', true],
  ['point-3', 'point', 3],
  ['views', 'metric', 'views'],
  ['30d', 'range', '30d'],
  ['sessions', 'metric', 'sessions'],
  ['point-2', 'point', 2],
  ['compare', 'compare', false],
  ['visitors', 'metric', 'visitors'],
  ['24h', 'range', '24h'],
];

const initial = { metric: 'visitors', compare: false, range: '24h', tab: 'Activity', point: null, event: 0 };

function select(state, key, value) {
  return { ...state, point: null, [key]: value };
}

function useTour(frame, steps) {
  const [view, setView] = useState(initial);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);
  const [pointer, setPointer] = useState(null);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPlaying(!media.matches);
    const motion = () => setPlaying(false);
    media.addEventListener('change', motion);
    let inView = false;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= 0.35;
      update();
    }, { threshold: 0.35 });
    observer.observe(frame.current);
    document.addEventListener('visibilitychange', update);
    return () => {
      media.removeEventListener('change', motion);
      document.removeEventListener('visibilitychange', update);
      observer.disconnect();
    };
  }, [frame]);

  useEffect(() => {
    if (!playing || !visible) return;
    const [target, key, value] = steps[step];
    const move = () => {
      const item = frame.current?.querySelector('[data-step="' + target + '"]')?.getBoundingClientRect();
      if (!item) return;
      const box = frame.current.getBoundingClientRect();
      setPointer({ left: item.left - box.left + item.width / 2, top: item.top - box.top + item.height / 2 });
    };
    const start = setTimeout(move, 1300);
    const press = setTimeout(() => {
      setPointer(pos => ({ ...pos, pressed: true }));
      setView(state => select(state, key, value));
    }, 2050);
    const next = setTimeout(() => {
      setPointer(pos => ({ ...pos, pressed: false }));
      setStep(i => (i + 1) % steps.length);
    }, 2450);
    window.addEventListener('resize', move);
    return () => {
      clearTimeout(start);
      clearTimeout(press);
      clearTimeout(next);
      window.removeEventListener('resize', move);
    };
  }, [frame, playing, visible, step, steps]);

  function manual(key, value) {
    setPlaying(false);
    setView(state => select(state, key, value));
  }

  function toggle() {
    if (!playing) {
      setStep(0);
      setView(initial);
      setPointer(null);
    }
    setPlaying(!playing);
  }

  return { view, manual, playing, toggle, pointer: playing && visible ? pointer : null };
}

function Rankings({ tab, current }) {
  const views = Number(current.kpis[1].value.replaceAll(',', ''));
  const visitors = Number(current.kpis[2].value.replaceAll(',', ''));
  const rows = tab === 'Pages'
    ? TOP_PAGES.map(p => [p.path, Number(p.views.replace(',', '')) * views / 4820])
    : tab === 'Sources'
      ? TOP_REFERRERS.map(r => [r.source, Number(r.visitors) * visitors / 1940])
      : SAMPLE_REGIONS.map(r => [r.country, Number(r.visitors) * visitors / 1940]);

  return rows.map(([name, count]) => (
    <div className="tour-rank" key={name}>
      <span>{name}</span>
      <span>{Math.round(count).toLocaleString('en-US')} {tab === 'Pages' ? 'views' : 'visitors'}</span>
      <div style={{ width: (100 * count / rows[0][1]) + '%' }} />
    </div>
  ));
}

const metrics = { visitors: 'Visitors', views: 'Page views', sessions: 'Sessions' };

// Illustrative counts aligned with the existing sample chart buckets.
const betaSamples = {
  '24h': {
    sessions: [62, 55, 86, 141, 208, 240, 252, 193, 218],
    previous: [0.78, 1.08, 0.92, 0.72, 0.91, 0.76, 0.81, 1.06, 0.85],
  },
  '7d': {
    sessions: [1850, 2100, 2300, 2430, 2310, 1990, 2150],
    previous: [1.12, 0.84, 0.91, 0.75, 0.95, 1.04, 0.82],
  },
  '30d': {
    sessions: [12600, 14600, 16200, 18200],
    previous: [0.92, 0.78, 0.92, 0.72],
  },
};

function BetaReport({ view, manual, current }) {
  const { range, metric, compare, point } = view;
  const sample = betaSamples[range];
  const series = current.series.map((bucket, index) => {
    const count = metric === 'sessions' ? sample.sessions[index] : bucket[metric];
    return { label: bucket.label, views: count, visitors: Math.round(count * sample.previous[index]) };
  });

  return (
    <div className="tour-beta">
      <div className="tour-toolbar">
        <h3><ChartNoAxesCombined size={16} /> {metrics[metric]} over time</h3>
        <div role="group" aria-label="Preview time range">
          {Object.keys(PREVIEW_RANGES).map(r => (
            <button key={r} type="button" data-step={r} aria-pressed={range === r}
              onClick={() => manual('range', r)}>{r}</button>
          ))}
        </div>
      </div>
      <div className="tour-toolbar">
        <div role="group" aria-label="Chart metric">
          {Object.entries(metrics).map(([id, label]) => (
            <button type="button" key={id} data-step={id} aria-pressed={metric === id}
              onClick={() => manual('metric', id)}>{label}</button>
          ))}
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" data-step="compare" checked={compare}
            onChange={e => manual('compare', e.target.checked)} />
          Compare to previous period
        </label>
      </div>
      <ChartSvg key={range + metric} series={series} point={point} onPoint={i => manual('point', i)}
        primary={metrics[metric].toLowerCase()} secondary="previously" compare={compare} />
      <div className="tour-legend">
        <span>{current.label}</span>
        {compare && <span>Previous period</span>}
      </div>
    </div>
  );
}

function DashboardTour({ beta }) {
  const frame = useRef(null);
  const { view, manual, playing, toggle, pointer } = useTour(frame, beta ? betaSteps : stableSteps);
  const { range, tab, point, event } = view;
  const current = PREVIEW_RANGES[range];
  const selected = SAMPLE_STREAMS[event];

  return (
    <div ref={frame} className="tour mt-4" data-ui="">
      <div className="tour-header">
        <span><Globe size={16} /> example.dev <span className="hidden sm:inline">/ {beta ? 'Dashboard' : 'Overview'}</span></span>
        <span>Sample data
          <button type="button" onClick={toggle}>
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? 'Pause tour' : 'Play tour'}
          </button>
        </span>
      </div>
      <div className="tour-metrics">
        {current.kpis.map(kpi => (
          <div key={kpi.label}>
            <span>{kpi.label}</span>
            <strong key={kpi.value}>{kpi.value}</strong>
            <small>{kpi.delta}</small>
          </div>
        ))}
      </div>
      <div className="tour-panels" onFocus={() => playing && manual('point', point)}>
        {beta ? (
          <BetaReport view={view} manual={manual} current={current} />
        ) : (
          <>
            <div>
              <div className="tour-toolbar">
                <h3><ChartNoAxesCombined size={16} /> Traffic momentum</h3>
                <div role="group" aria-label="Preview time range">
                  {Object.keys(PREVIEW_RANGES).map(r => (
                    <button key={r} type="button" data-step={r} aria-pressed={range === r}
                      onClick={() => manual('range', r)}>{r}</button>
                  ))}
                </div>
              </div>
              <ChartSvg key={range} series={current.series} point={point} onPoint={i => manual('point', i)} />
              <div className="tour-legend"><span>Page views</span><span>Unique visitors</span></div>
            </div>
            <div>
              <div className="tour-toolbar" role="group" aria-label="Explore sample reports">
                {['Activity', 'Pages', 'Sources', 'Regions'].map(name => (
                  <button key={name} type="button" data-step={name} aria-pressed={tab === name}
                    onClick={() => manual('tab', name)}>{name}</button>
                ))}
              </div>
              {tab === 'Activity' ? (
                <>
                  {SAMPLE_STREAMS.slice(0, 5).map((row, i) => (
                    <button type="button" className="tour-row" key={row.id} data-step={'event-' + i}
                      aria-pressed={event === i} onClick={() => manual('event', i)}>
                      {row.device.startsWith('Mobile') ? <Smartphone size={14} /> : <Monitor size={14} />}
                      <code>{row.path}</code><span>{row.country}</span><time>{row.time}</time>
                    </button>
                  ))}
                  <div className="tour-detail">
                    <Radio size={14} /> {selected.city} · {selected.device} · {selected.referrer}
                  </div>
                </>
              ) : (
                <div key={tab + range}>
                  <Rankings tab={tab} current={current} />
                  <div className="tour-detail"><Activity size={14} />{current.label} · {tab === 'Pages' ? 'Top pages' : tab === 'Sources' ? 'Ingress sources' : 'Top countries'}</div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      <div aria-hidden="true" className="tour-pointer" hidden={!playing}
        style={{ left: pointer?.left ?? '40%', top: pointer?.top ?? '50%', opacity: pointer ? 1 : 0 }}>
        <MousePointer2 size={26} fill="white" stroke="black" />
        {pointer?.pressed && <i />}
      </div>
    </div>
  );
}

export default function ProductPreview() {
  const [beta, setBeta] = useState(false);
  return (
    <section id="preview" className="py-20 sm:py-24 bg-[#0A0A0A]">
      <div className="mkt-container">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <h2 className="mkt-h2">One screen. Live numbers.</h2>
            <p className="mkt-lead mt-4 max-w-[54ch] text-[#B3B3AF]">
              Explore a visit in V1 or compare traffic across periods in V2 Beta. Watch either tour or take over at any time.
            </p>
          </div>
          <Link to="/features" className="mkt-link shrink-0">
            Inspect platform features
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div role="group" aria-label="Dashboard version" className="tour-version mt-8">
          <button type="button" aria-pressed={!beta} onClick={() => setBeta(false)}>V1 Stable</button>
          <button type="button" aria-pressed={beta} onClick={() => setBeta(true)}>V2 Beta</button>
        </div>
        <DashboardTour key={beta ? 'beta' : 'stable'} beta={beta} />
      </div>
    </section>
  );
}
