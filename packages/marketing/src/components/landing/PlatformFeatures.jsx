import { useEffect, useRef, useState } from 'react';
import ReportGallery from './ReportGallery';

const MANIFESTO_TOKENS = [
  { text: 'Most', accent: false },
  { text: 'analytics', accent: false },
  { text: 'tools', accent: false },
  { text: 'are', accent: false },
  { text: 'built', accent: false },
  { text: 'for', accent: false },
  { text: 'ad', accent: false },
  { text: 'networks,', accent: false },
  { text: 'not', accent: false },
  { text: 'for', accent: false },
  { text: 'builders.', accent: true },
  { text: 'Know', accent: false },
  { text: 'if', accent: false },
  { text: 'your', accent: false },
  { text: 'launch', accent: false },
  { text: 'works', accent: false },
  { text: 'without', accent: false },
  { text: 'invasive', accent: false },
  { text: 'replays.', accent: true },
];

export default function PlatformFeatures() {
  const manifestoRef = useRef(null);
  const [litCount, setLitCount] = useState(MANIFESTO_TOKENS.length);

  useEffect(() => {
    const el = manifestoRef.current;
    if (!el) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return undefined;
    }

    const updateProgress = () => {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const start = vh * 0.92;
      const end = vh * 0.25;
      const raw = (start - rect.top) / Math.max(start - end, 1);
      const clamped = Math.min(1, Math.max(0.18, raw));
      const next = Math.round(clamped * MANIFESTO_TOKENS.length);
      setLitCount(next);
    };

    updateProgress();
    window.addEventListener('scroll', updateProgress, { passive: true });
    return () => window.removeEventListener('scroll', updateProgress);
  }, []);

  return (
    <section id="features" className="py-20 sm:py-28 bg-[#050505]">
      <div className="mkt-container">
        <div ref={manifestoRef} className="pb-16 lg:pb-20">
          <p className="max-w-3xl text-2xl font-medium leading-[1.35] tracking-[-0.02em] lg:text-[2rem]">
            {MANIFESTO_TOKENS.map((tok, i) => {
              const lit = i < litCount;
              return (
                <span
                  key={`${tok.text}-${i}`}
                  className={`editorial-word ${
                    tok.accent ? 'editorial-word-accent' : ''
                  } ${lit ? 'is-lit' : ''}`}
                >
                  {tok.text}{' '}
                </span>
              );
            })}
          </p>
        </div>

        <ReportGallery />
      </div>
    </section>
  );
}
