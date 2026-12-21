import { createElement } from 'react';
import { Activity, Compass, Monitor, MousePointerClick, Route, Globe } from 'lucide-react';

const features = [
  [Activity, 'Real-time visitor monitoring', 'See active visitors and the routes they’re viewing as events arrive.'],
  [Compass, 'Traffic attribution', 'Compare direct visits, referring domains and campaigns tagged with UTM parameters.'],
  [Route, 'Route performance', 'Find popular pages and see where visitors enter and leave your site.'],
  [Monitor, 'Devices and browsers', 'Compare operating systems, browsers and viewport sizes across your audience.'],
  [Globe, 'Geography', 'See approximate traffic by location using server-side IP geolocation.'],
  [MousePointerClick, 'Custom events', 'Use the SDK to track signups, button clicks and conversions that matter to your product.'],
];

export default function PlatformFeatures() {
  return (
    <section className="mkt-container py-16 sm:py-24">
      <h2 className="mkt-h2 text-balance">One analytics platform. Multiple deployment options.</h2>
      <div className="mt-10 grid gap-x-10 md:grid-cols-2 lg:grid-cols-3">
        {features.map(([Icon, title, description]) => (
          <div key={title} className="border-t border-white/15 py-8">
            {createElement(Icon, { className: 'mb-5 size-5', 'aria-hidden': true })}
            <h3 className="text-xl font-medium">{title}</h3>
            <p className="mt-3 max-w-[42ch] text-pretty text-[#B3B3AF]">{description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
