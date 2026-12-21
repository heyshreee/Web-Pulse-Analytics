import { useState } from 'react';
import { ArrowRight, Minus, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';

const FAQS = [
  {
    q: 'What is the difference between Cloud and Self-Hosted?',
    a: 'WebPulse runs the Cloud service. With Self-Hosted, you operate WebPulse Community on your own infrastructure.',
  },
  {
    q: 'Do both versions use the same tracking SDK?',
    a: 'Yes. Configure the tracker to send events to the API for your chosen deployment.',
  },
  {
    q: 'Where is my analytics data stored?',
    a: 'Cloud uses WebPulse-managed storage. Community stores records in the PostgreSQL database configured by the operator.',
  },
  {
    q: 'Do I need a server for Cloud?',
    a: 'No. We host the application and database. You add the tracking script to your website.',
  },
  {
    q: 'Do I need a server for Self-Hosted?',
    a: 'Yes. You need compatible infrastructure, a supported database and application configuration. Our Docker Compose setup includes PostgreSQL and PostgREST.',
  },
  {
    q: 'Does Self-Hosted require a Cloud subscription?',
    a: 'No. You can run Community independently without a Cloud subscription. You cover hosting and operating costs.',
  },
  {
    q: 'Who handles updates and backups?',
    a: 'WebPulse manages Cloud operations. Self-hosted operators schedule upgrades, back up their data and test recovery.',
  },
  {
    q: 'Is WebPulse open source?',
    a: 'Yes. The public GitHub repository includes the source code and MIT license. Review the license for the release you deploy.',
  },
];

export default function LandingFaq() {
  const [openIndex, setOpenIndex] = useState(0);

  return (
    <section id="faq" className="py-20 sm:py-24 bg-[#050505]">
      <div className="mkt-container">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="mkt-h2">Frequently asked questions</h2>
            <p className="mkt-lead mt-4 max-w-[40ch] text-[#B3B3AF]">
              Compare hosting, storage and maintenance before you choose.
            </p>
            <div className="mt-6 flex flex-wrap gap-5">
              <Link to="/help" className="mkt-link">
                Visit help center
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link to="/security" className="mkt-link">
                Security disclosures
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="space-y-3 lg:col-span-8">
            {FAQS.map((item, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div key={item.q} className="bg-[#0B0B0B] px-6">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIndex(isOpen ? -1 : idx)}
                    className="flex w-full items-center justify-between gap-4 py-5 text-left transition-colors hover:text-[#FFFFFF]"
                  >
                    <span className="text-base font-medium text-[#F5F5F4]">
                      {item.q}
                    </span>
                    {isOpen ? (
                      <Minus className="h-4 w-4 shrink-0 text-[#FFFFFF]" aria-hidden="true" />
                    ) : (
                      <Plus className="h-4 w-4 shrink-0 text-[#969690]" aria-hidden="true" />
                    )}
                  </button>
                  {isOpen && (
                    <p className="max-w-[62ch] pb-5 pr-8 text-base leading-relaxed text-[#B3B3AF]">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
