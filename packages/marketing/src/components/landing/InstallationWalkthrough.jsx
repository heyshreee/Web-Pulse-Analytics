import { documentationUrl } from '@webpulse/utilities';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy } from 'lucide-react';
import { CANONICAL_DOMAINS } from '@webpulse/constants';
import { API_DOMAIN } from '../../utils/urls';
import { installationSnippet } from '../../utils/installation';

const steps = ['Create a project', 'Install the tracker', 'Verify your domain', 'See your analytics'];
const button = 'px-4 py-3 text-sm text-left aria-pressed:bg-white aria-pressed:text-black hover:underline focus-visible:outline-offset-2';

function CopySnippet({ code }) {
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setMessage('Copied');
    } catch {
      setMessage('Select the code and copy it manually.');
    }
  }
  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-[#222] px-5 py-3">
        <span className="font-mono text-sm">index.html</span>
        <button type="button" onClick={copy} className="mkt-link"><Copy size={14} /> Copy snippet</button>
      </div>
      <pre tabIndex={0} className="p-5 text-sm leading-6 whitespace-pre-wrap break-all select-all"><code>{code}</code></pre>
      <p role="status" className="px-5 pb-4 text-sm text-[#ccc]">{message}</p>
    </>
  );
}

function Guide({ self }) {
  const [step, setStep] = useState(0);
  const [id, setId] = useState('');
  const local = typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const community = local && window.location.port === '5274';
  const [site, setSite] = useState(community ? window.location.origin : 'http://localhost:5174');
  const [api, setApi] = useState(community ? 'http://127.0.0.1:3001' : 'http://localhost:3000');
  const cloudDev = local && window.location.port === '5174';
  const { error, code } = self
    ? installationSnippet(site, api, id)
    : installationSnippet(cloudDev ? window.location.origin : CANONICAL_DOMAINS.CDN,
      cloudDev ? API_DOMAIN : CANONICAL_DOMAINS.API, id);
  const instructions = [
    self ? 'Start Community, sign in to your console and create a project. Copy its public tracking ID.'
      : 'Sign in to WebPulse Cloud. Create a project for your site and copy its public tracking ID.',
    (self ? 'Set the origins serving tracker.js and the API. ' : '') +
      'Paste the script once in the <head> of each page. It sends the first page view automatically.',
    'In project settings, check that the allowed origins include the exact site you track, including the protocol and any port. Open that site in a new tab.',
    'Open the project overview and look for the page you just visited. If it is missing, check the tracking ID and the response to /track/events in your browser’s Network panel.',
  ];
  function field(label, value, change, placeholder) {
    return (
      <label className="block text-sm">{label}
        <input className="mt-2 block w-full border border-[#444] bg-[#050505] p-3 font-mono text-sm"
          autoComplete="off" spellCheck={false} value={value} placeholder={placeholder}
          onChange={event => change(event.target.value)} />
      </label>
    );
  }
  return (
    <div className="grid gap-8 md:grid-cols-[2fr_3fr]">
      <div>
        <ol className="divide-y divide-[#222] border border-[#222]">
          {steps.map((title, index) => (
            <li key={title}>
              <button type="button" className={button + ' w-full'} aria-pressed={step === index} onClick={() => setStep(index)}>
                <span className="mr-4 font-mono">0{index + 1}</span>{title}
              </button>
              {step === index && <p className="bg-[#101010] p-4 leading-6 text-[#ccc]">{instructions[index]}</p>}
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap gap-5">
          <Link className="mkt-link" to={documentationUrl(self ? '/docs/deployment#community' : '/docs/getting-started#quick-start')}>
            {self ? 'Set up Community' : 'Cloud quick start'}
          </Link>
          <Link className="mkt-link" to="/integrations">Integration guides</Link>
        </div>
      </div>
      <div className="min-w-0 border border-[#222] bg-[#050505]">
        <div className="space-y-4 bg-[#101010] p-5">
          {self && <>
            {field('Tracker origin', site, setSite)}
            {field('API origin', api, setApi)}
          </>}
          {field('Public tracking ID', id, setId, 'YOUR_TRACKING_ID')}
          {!id.trim() && <p className="text-sm text-[#bbb]">Replace YOUR_TRACKING_ID before publishing.</p>}
        </div>
        {error ? <p role="alert" className="p-5">{error}</p> : <CopySnippet key={code} code={code} />}
      </div>
    </div>
  );
}

export default function InstallationWalkthrough() {
  const [self, setSelf] = useState(false);
  return (
    <section id="installation" className="py-20 sm:py-24" aria-labelledby="install-title">
      <div className="mkt-container">
        <h2 id="install-title" className="mkt-h2">From zero to analytics in minutes.</h2>
        <div role="group" aria-label="Installation mode" className="my-8 inline-flex border border-[#333]">
          <button className={button} aria-pressed={!self} onClick={() => setSelf(false)}>Cloud</button>
          <button className={button} aria-pressed={self} onClick={() => setSelf(true)}>Self-Hosted</button>
        </div>
        <Guide key={String(self)} self={self} />
      </div>
    </section>
  );
}
