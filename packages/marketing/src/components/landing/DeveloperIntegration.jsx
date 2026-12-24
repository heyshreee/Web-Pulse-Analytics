import { documentationUrl } from '@webpulse/utilities';
import { API_DOMAIN, TRACKER_URL } from '../../utils/urls';
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import CopyButton from '../CopyButton';
import CodeSnippet from '../marketing/CodeSnippet';

const SDK_EXAMPLES = [
  {
    id: 'html',
    label: 'HTML',
    filename: 'index.html',
    summary: 'Replace YOUR_TRACKING_ID with the public tracking ID from your project.',
    code: `<script defer
  src="${TRACKER_URL}"
  data-api="${API_DOMAIN}/api/v1"
  data-site="YOUR_TRACKING_ID"></script>`,
  },
  {
    id: 'react',
    label: 'React',
    filename: 'AnalyticsProvider.jsx',
    summary: 'Load the script once and call window.tracker() inside your router effect on navigation.',
    code: `import { useEffect } from 'react';

export function AnalyticsProvider({ trackingId, children }) {
  useEffect(() => {
    const script = document.createElement('script');
    script.src = '${TRACKER_URL}';
    script.dataset.api = '${API_DOMAIN}/api/v1';
    script.async = true;
    script.onload = () => {
      window.tracker?.('init', trackingId);
      window.tracker?.('track', 'page_view');
    };
    document.head.appendChild(script);
    return () => script.remove();
  }, [trackingId]);

  return children;
}`,
  },
  {
    id: 'next',
    label: 'Next.js',
    filename: 'app/layout.jsx',
    summary: 'Include this component once in the root layout.',
    code: `import Script from 'next/script';

export function Analytics() {
  return <Script strategy="afterInteractive"
    src="${TRACKER_URL}"
    data-api="${API_DOMAIN}/api/v1"
    data-site="YOUR_TRACKING_ID" />;
}`,
  },
  {
    id: 'events',
    label: 'Custom Events',
    filename: 'events.js',
    summary: 'Emit conversion or UI actions alongside optional JSON metadata.',
    code: `// Trigger on button click, form submit, or tier change
window.tracker?.('track', 'upgrade_clicked', {
  plan: 'pro',
  billing: 'monthly',
  source: 'pricing_table',
});`,
  },
  {
    id: 'rest',
    label: 'REST Ingestion',
    filename: 'ingest.sh',
    summary: 'Post server-side or backend telemetry directly via x-api-key header.',
    code: `curl -X POST ${API_DOMAIN}/api/v1/track/events \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: YOUR_TRACKING_ID" \\
  -d '{
    "url": "https://example.com/pricing",
    "referrer": "https://github.com/heyshreee/Web-Pulse-Analytics",
    "event": "page_view"
  }'`,
  },
  {
    id: 'count',
    label: 'Count Endpoint',
    filename: 'count.js',
    summary: 'Fetch aggregate route hit counts for documentation badges or dashboards.',
    code: `const target = encodeURIComponent('https://example.com/docs/api');
const res = await fetch(
  \`${API_DOMAIN}/api/v1/analytics/count?url=\${target}\`
);
const { count } = await res.json();`,
  },
];

export default function DeveloperIntegration() {
  const [selectedId, setSelectedId] = useState('html');
  const current = SDK_EXAMPLES.find((ex) => ex.id === selectedId) || SDK_EXAMPLES[0];

  return (
    <section id="integration" className="py-20 sm:py-24 bg-[#0E0E11]">
      <div className="mkt-container">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-4 min-w-0">
            <h2 className="mkt-h2">Install the tracker</h2>
            <p className="mkt-body mt-4">
              Choose your framework and add the snippet once to your site. Verify the first page view in your dashboard.
            </p>
            <div className="mt-8 flex flex-wrap gap-6">
              <Link to={documentationUrl('/docs/getting-started')} className="mkt-link">
                Read integration guide
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link to="/api" className="mkt-link">
                Explore API reference
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <details className="mt-6 text-[13px]">
              <summary className="cursor-pointer text-[#EDEDEF]">More API examples</summary>
              {SDK_EXAMPLES.slice(3).map(example => (
                <details key={example.id} className="mt-3 rounded-md border border-white/[0.08] p-3">
                  <summary className="cursor-pointer">{example.label}</summary>
                  <CodeSnippet code={example.code} />
                  <CopyButton text={example.code} label="Copy" />
                </details>
              ))}
            </details>
          </div>

          <div className="lg:col-span-8 min-w-0" data-ui="">
            <div className="rounded-lg overflow-hidden border border-white/[0.08] bg-[#0E0E11]">
              <div
                role="tablist"
                aria-label="SDK integration examples"
                className="flex flex-wrap border-b border-white/[0.08] bg-[#0E0E11]"
              >
                {SDK_EXAMPLES.slice(0, 3).map((tab) => {
                  const active = tab.id === current.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedId(tab.id)}
                      className={`px-3 sm:px-4 py-3 text-[13px] transition-colors ${
                        active
                          ? 'bg-[#141418] font-medium text-[#FFFFFF] border-b border-b-[#5E6AD2]'
                          : 'text-[#B3B3AF] hover:text-[#FFFFFF]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3">
                <code className="font-mono text-[13px] text-[#8A8F98]">
                  {current.filename}
                </code>
                <CopyButton text={current.code} label="Copy snippet" />
              </div>

              <div role="tabpanel" className="bg-[#0E0E11]">
                <CodeSnippet code={current.code} />
              </div>

              <div className="border-t border-white/[0.08] bg-[#0E0E11] px-5 py-3">
                <p className="text-sm text-[#B3B3AF]">{current.summary}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
