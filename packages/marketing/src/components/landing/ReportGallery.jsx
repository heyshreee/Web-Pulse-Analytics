import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Expand, Pause, Play, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import './ReportGallery.css';

const intervalMs = 6000;
const reports = [
  {
    id: 'live', title: 'Real-time analytics',
    description: 'See which pages people are reading right now and follow visits as they arrive.',
    alt: 'Live visitors chart with active routes for the homepage, docs and pricing.',
  },
  {
    id: 'sources', title: 'Traffic sources',
    description: 'Compare direct visits with referrals from a blog, newsletter or documentation site.',
    alt: 'Top referring channels ranked by visitors and share of traffic.',
  },
  {
    id: 'pages', title: 'Page performance',
    description: 'Compare page views and unique visitors across your most popular routes.',
    alt: 'Top pages report comparing views and visitors for three routes.',
  },
  {
    id: 'audience', title: 'Audience breakdown',
    description: 'Check which browsers and operating systems to prioritize when testing your site.',
    alt: 'Browser shares and session counts for Windows, iOS and Android.',
  },
  {
    id: 'events', title: 'Custom events',
    description: 'Track a signup click and compare how often it fired with how many visitors clicked.',
    alt: 'Custom events report showing four signup clicks from four visitors.',
  },
];

export default function ReportGallery() {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(false);
  const gallery = useRef(null);
  const dialog = useRef(null);
  const report = reports[index];
  const src = '/dashboard-reports/' + report.id + '.png';

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPlaying(!motion.matches);
    const pause = () => setPlaying(false);
    motion.addEventListener('change', pause);
    let inView = false;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= 0.4;
      update();
    }, { threshold: 0.4 });
    observer.observe(gallery.current);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      motion.removeEventListener('change', pause);
    };
  }, []);

  useEffect(() => {
    if (!visible || !playing) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % reports.length), intervalMs);
    return () => clearInterval(timer);
  }, [visible, playing]);

  function select(next) {
    setPlaying(false);
    setIndex((next + reports.length) % reports.length);
  }

  return (
    <div ref={gallery} role="region" aria-label="Dashboard reports">
      <div className="mb-9 flex flex-wrap items-end justify-between gap-5">
        <h2 className="mkt-h2">What it actually tracks.</h2>
        <Link to="/features" className="mkt-link">
          Review all platform features <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-12 lg:gap-10">
        <div className="grid grid-cols-2 gap-px bg-[#222] lg:col-span-4 lg:grid-cols-1" role="group" aria-label="Choose a report">
          {reports.map((item, i) => (
            <button key={item.id} type="button" aria-pressed={index === i}
              aria-controls="report-preview" onClick={() => select(i)}
              className="report-choice relative last:col-span-2 lg:last:col-span-1">
              <span className="font-mono text-xs text-[#B3B3AF]" aria-hidden="true">0{i + 1}</span>
              {item.title}
              {index === i && playing && visible && (
                <span aria-hidden="true" className="report-progress" style={{ animationDuration: intervalMs + 'ms' }} />
              )}
            </button>
          ))}
        </div>
        <figure id="report-preview" className="min-w-0 border border-[#222] bg-[#0E0E11] lg:col-span-8">
          <div className="flex items-center justify-between gap-1 border-b border-[#222] px-3 sm:px-5">
            <span className="text-xs text-[#B3B3AF]">V2 Beta · Demo data</span>
            <div className="flex">
              <button className="report-control" type="button" aria-label="Previous report" onClick={() => select(index - 1)}><ArrowLeft size={16} /></button>
              <button className="report-control" type="button" aria-label={playing ? 'Pause reports' : 'Play reports'} onClick={() => setPlaying(!playing)}>
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <button className="report-control" type="button" aria-label="Next report" onClick={() => select(index + 1)}><ArrowRight size={16} /></button>
            </div>
          </div>
          <button type="button" className="report-image" aria-label={'Enlarge ' + report.title} aria-haspopup="dialog"
            onClick={() => { setPlaying(false); dialog.current.showModal(); }}>
            <img key={report.id} loading="lazy" src={src} alt={report.alt} />
            <Expand className="absolute bottom-2 right-2 bg-black p-1" size={24} aria-hidden="true" />
          </button>
          <figcaption className="border-t border-[#222] p-5 sm:p-6" aria-live={playing ? 'off' : 'polite'}>
            <h3 className="mkt-h3">{report.title}</h3>
            <p className="mkt-body mt-2 min-h-[4.8em] text-[#B3B3AF] sm:min-h-[3.2em]">{report.description}</p>
          </figcaption>
        </figure>
      </div>
      <dialog ref={dialog} aria-label={report.title} className="report-dialog">
        <div className="flex items-center justify-between border-b border-[#222] pl-4">
          <span className="text-sm">{report.title}</span>
          <button className="report-control" type="button" aria-label="Close screenshot" onClick={() => dialog.current.close()}><X size={18} /></button>
        </div>
        <div className="max-h-[75dvh] overflow-auto" tabIndex={0} role="region" aria-label="Full-size dashboard screenshot">
          <img loading="lazy" className="max-w-none" src={src} alt={report.alt} />
        </div>
      </dialog>
    </div>
  );
}
