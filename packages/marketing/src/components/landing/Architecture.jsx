import { Link } from 'react-router-dom';

const paths = [
  ['WebPulse Cloud', [
    'Register your website in your Cloud workspace.',
    'Verify the origins allowed to send events.',
    'Install the tracking SDK with your project ID.',
    'The tracker sends events to the managed ingestion API.',
    'WebPulse stores analytics in managed PostgreSQL.',
    'Your dashboard reads analytics via REST and receives live updates where Socket.IO is available.',
  ]],
  ['WebPulse Self-Hosted', [
    'Provision a server and a domain you control.',
    'Choose the supported Docker Compose configuration.',
    'Configure PostgreSQL and the application environment.',
    'Start the services and expose your API over HTTPS.',
    'Create a project, verify its origins and point the SDK at your API.',
    'Sign in to your own dashboard and verify the first visit.',
  ]],
];

export default function Architecture() {
  return (
    <>
      <section className="bg-[#0A0A0A] py-16 sm:py-24">
        <div className="mkt-container">
          <h2 className="mkt-h2">Deployment architecture</h2>
          <div className="mt-10 grid gap-12 md:grid-cols-2">
            {paths.map(([title, steps]) => (
              <div key={title}>
                <h3 className="mb-5 text-2xl font-semibold">{title}</h3>
                <ol className="list-decimal border-t border-white/15 pl-6 text-[#C8C8C4] marker:font-mono marker:text-[#969690]">
                  {steps.map(step => <li key={step} className="mt-4 pl-2">{step}</li>)}
                </ol>
              </div>
            ))}
          </div>
          <p className="mt-10 border-t border-white/15 pt-6 text-[#C8C8C4]">
            Self-hosted operators manage server security, backups, updates, availability and capacity.
          </p>
        </div>
      </section>
      <section className="mkt-container grid gap-10 py-16 sm:py-24 md:grid-cols-2">
        <div>
          <h2 className="mkt-h2">Privacy and data ownership</h2>
          <p className="mt-5 max-w-[50ch] text-[#B3B3AF]">
            The tracker sets no visitor cookies and writes no tracking keys to localStorage or
            sessionStorage. WebPulse processes events on the server, checks allowed origins
            and does not build advertising profiles or record session replays.
          </p>
        </div>
        <div>
          <h3 className="text-xl font-medium">Understand what data is collected.</h3>
          <p className="mt-4 max-w-[55ch] text-[#B3B3AF]">
            WebPulse stores visitor IP addresses with analytics records and uses them for
            approximate geolocation, security and duplicate filtering. Self-hosted operators
            control database access and manage retention within the limits of their release
            and applicable privacy obligations.
          </p>
          <div className="mt-6 flex flex-wrap gap-5">
            <Link className="mkt-link" to="/privacy">Privacy Policy</Link>
            <Link className="mkt-link" to="/privacy#collect">Technical Data Disclosure</Link>
          </div>
        </div>
      </section>
    </>
  );
}
