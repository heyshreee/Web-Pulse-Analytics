import { createElement, useState } from 'react';
import { ArrowRight, Cloud, Database, Globe, PanelsTopLeft, Server } from 'lucide-react';
import { Link } from 'react-router-dom';

function DeploymentDiagram() {
  const [privateHost, setPrivateHost] = useState(false);
  const steps = [
    [Globe, 'Your website', 'Lightweight tracking script'],
    [privateHost ? Server : Cloud, privateHost ? 'Your ingestion API' : 'WebPulse Cloud API', 'Origin verification and event processing'],
    [Database, privateHost ? 'Your PostgreSQL database' : 'Managed PostgreSQL', privateHost ? 'You manage storage and backups' : 'WebPulse manages database storage'],
    [PanelsTopLeft, privateHost ? 'Your dashboard' : 'Cloud dashboard', 'REST API and supported Socket.IO streams'],
  ];

  return (
    <figure className="border border-white/15 bg-[#0A0A0A]">
      <figcaption className="px-6 pt-6 text-lg font-medium">Where your data goes</figcaption>
      <div role="group" aria-label="Preview deployment" className="mx-6 mt-4 grid grid-cols-2 border border-white/15">
        {['Cloud', 'Self-Hosted'].map((label, index) => (
          <button key={label} type="button" aria-pressed={privateHost === (index === 1)}
            onClick={() => setPrivateHost(index === 1)}
            className="py-3 text-sm font-medium text-[#B3B3AF] hover:text-white aria-pressed:bg-white aria-pressed:text-black">
            {label}
          </button>
        ))}
      </div>
      <ol aria-live="polite" aria-atomic="true" className="p-6">
        {steps.map(([Icon, title, detail], index) => (
          <li key={title} className="relative flex items-start gap-4 pb-6 last:pb-0">
            {index < steps.length - 1 && <span aria-hidden="true" className="absolute top-10 bottom-0 left-5 w-px bg-white/25" />}
            <span className="grid size-10 shrink-0 place-items-center border border-white/15 bg-[#111]">
              {createElement(Icon, { className: 'size-5', 'aria-hidden': true })}
            </span>
            <div>
              <p className="font-medium">{title}</p>
              <p className="text-sm text-[#B3B3AF]">{detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </figure>
  );
}

export default function Hero({ cloudStart }) {
  return (
    <section className="relative py-12 sm:py-16 lg:py-20">
      <div className="mkt-container">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-5xl xl:text-6xl">
              Your analytics.<br />Your infrastructure.<br />
              <span className="text-[#B3B3AF]">Your choice.</span>
            </h1>
            <p className="mkt-lead mt-6 max-w-[53ch] text-pretty text-[#C8C8C4]">
              See visitors, routes, traffic sources, devices and custom events in real time.
              One lightweight script tracks website traffic without setting visitor cookies.
            </p>
            <p className="mt-4 max-w-[52ch] text-pretty text-[#B3B3AF]">
              Start with managed WebPulse Cloud or run the platform on infrastructure you control.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a href={cloudStart} className="mkt-btn mkt-btn-primary mkt-btn-lg">
                Start with Cloud <ArrowRight className="size-4" aria-hidden="true" />
              </a>
              <Link to="/docs/deployment#community" className="mkt-btn mkt-btn-secondary mkt-btn-lg">
                Explore Self-Hosting
              </Link>
            </div>
            <Link to="/docs" className="mkt-link mt-5">
              Read the documentation <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="lg:col-span-5"><DeploymentDiagram /></div>
        </div>
      </div>
    </section>
  );
}
