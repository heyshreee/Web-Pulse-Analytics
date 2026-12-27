import { version } from '../../../package.json';
import { useEffect, useRef, useState } from 'react';
import { documentationUrl } from '@webpulse/utilities';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import Logo from '../Logo';
import { operationalLabel, platformLabel } from '../../utils/platformLabel';

export const REPO_URL = 'https://github.com/heyshreee/Web-Pulse-Analytics';

function PlatformStatus() {
  const link = useRef(null);
  const [label, setLabel] = useState(null);

  useEffect(() => {
    if (import.meta.env.PROD && !['www.webpulseanalytics.tech', 'webpulseanalytics.tech'].includes(location.hostname)) return;
    let timer;
    let request;
    async function refresh() {
      if (document.hidden) return;
      request = new AbortController();
      const { signal } = request;
      try {
        const response = await fetch('/platform-status.json', {
          credentials: 'omit',
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        });
        const result = response.ok && await response.json();
        if (!signal.aborted) setLabel(platformLabel(result));
      } catch {
        if (!signal.aborted) setLabel(null);
      }
    }
    const stop = () => {
      clearInterval(timer);
      request?.abort();
    };
    const update = () => {
      stop();
      if (document.hidden) return;
      refresh();
      timer = setInterval(refresh, 120000);
    };
    const observer = new IntersectionObserver(([entry]) => {
      stop();
      document.removeEventListener('visibilitychange', update);
      if (entry.isIntersecting) {
        document.addEventListener('visibilitychange', update);
        update();
      }
    });
    observer.observe(link.current);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      stop();
    };
  }, []);

  return (
    <a
      ref={link}
      href="https://status.webpulseanalytics.tech/"
      className="inline-flex items-center gap-3 rounded-full border border-white/15 bg-black px-4 py-2 text-sm font-medium text-[#ededed] hover:border-white/30"
    >
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${label === operationalLabel ? 'bg-[#10b981]' : 'bg-zinc-500'}`} />
      {label || 'System status'}
    </a>
  );
}

export default function MarketingFooter() {
  const year = new Date().getFullYear();

  const columns = [
    {
      heading: 'Product',
      links: [
        { to: '/features', label: 'Features' },
        { to: '/integrations', label: 'Integrations' },
        { to: '/pricing', label: 'Pricing' },
        { to: '/api', label: 'REST API' },
        { to: '/changelog', label: 'Changelog' },
      ],
    },
    {
      heading: 'Developers',
      links: [
        { to: documentationUrl(), label: 'Documentation' },
        { to: documentationUrl('/docs/deployment'), label: 'Cloud and self-hosting' },
        { to: documentationUrl('/docs/getting-started'), label: 'Getting started' },
        { to: documentationUrl('/docs/api'), label: 'API reference' },
        { to: REPO_URL, label: 'GitHub repository', external: true },
      ],
    },

    {
      heading: 'Legal',
      links: [
        { to: '/blog', label: 'Engineering blog' },
        { to: '/community', label: 'Community' },
        { to: '/help', label: 'Help center' },
        { to: '/privacy', label: 'Privacy policy' },
        { to: '/terms', label: 'Terms of service' },
        { to: '/cookies', label: 'Cookie policy' },
      ],
    },
  ];

  return (
    <footer className="relative border-t border-white/[0.08]">
      <div className="mkt-container py-14 lg:py-20">
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 md:grid-cols-10">
          <div className="col-span-2 md:col-span-4">
            <Logo />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#B3B3AF]">
              WebPulse Analytics. Fast, cookie-conscious web telemetry built for developers
              who want answers without ad-tech bloat.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mkt-btn mkt-btn-secondary mkt-btn-sm"
              >
                Open source on GitHub
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {columns.map((col) => (
            <nav key={col.heading} aria-label={col.heading} className="md:col-span-2">
              <h2 className="mb-4 text-[13px] font-medium text-[#8A8F98]">
                {col.heading}
              </h2>
              <ul className="space-y-2.5">
                {col.links.map((item) => (
                  <li key={item.label}>
                    {item.external ? (
                      <a
                        href={item.to}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sm text-[#EDEDEF] transition-colors hover:text-[#FFFFFF]"
                      >
                        {item.label}
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ) : item.externalSameTab ? (
                      <a
                        href={item.to}
                        className="inline-block text-sm text-[#EDEDEF] transition-colors hover:text-[#FFFFFF]"
                      >
                        {item.label}
                      </a>
                    ) : (
                      <Link
                        to={item.to}
                        className="inline-block text-sm text-[#EDEDEF] transition-colors hover:text-[#FFFFFF]"
                      >
                        {item.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-14 border-t border-white/[0.08] flex flex-col items-start justify-between gap-4 pt-6 sm:flex-row sm:items-center">
          <p className="text-[13px] text-[#8A8F98]">
            &copy; {year} WebPulse Analytics <a href="/changelog" className="font-mono hover:text-white">v{version}</a>
          </p>
          <p className="text-[13px] text-[#8A8F98]">
            <PlatformStatus />
          </p>
        </div>
      </div>
    </footer>
  );
}
