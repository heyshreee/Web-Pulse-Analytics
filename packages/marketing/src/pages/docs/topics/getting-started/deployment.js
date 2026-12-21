import { documentationUrl } from '@webpulse/utilities';

export default {
    title: 'Cloud or self-hosted?',
    description: 'Compare WebPulse Cloud and Community, install a private instance with Docker Compose, and verify your first page view.',
    sections: [
        {
            id: 'compare',
            heading: 'Choose who runs the service',
            blocks: [
                {
                    type: 'table',
                    headers: ['Responsibility', 'Cloud', 'Self-hosted Community'],
                    rows: [
                        ['Operations', 'WebPulse manages updates and infrastructure', 'You manage updates, backups and recovery'],
                        ['Data', 'Managed storage with project access controls', 'Your own PostgreSQL volume'],
                        ['Accounts', 'WebPulse accounts and plan limits', 'Local accounts and instance rate limits'],
                        ['Billing', 'Features depend on your plan', 'No payment provider required']
                    ]
                },
                {
                    type: 'links',
                    items: [
                        { to: documentationUrl('/docs/deployment#cloud'), label: 'Use Cloud', desc: 'Start with a hosted project.' },
                        { to: documentationUrl('/docs/deployment#community'), label: 'Run Community', desc: 'Install on a private machine.' }
                    ]
                }
            ]
        },
        {
            id: 'cloud',
            heading: 'Start with Cloud',
            blocks: [
                {
                    type: 'p',
                    text: 'Sign in to the hosted dashboard, create a project and verify your website origin. Copy the project’s installation snippet into your site. Open a page and check the dashboard for a visit. Your plan determines your quotas and Beta access.'
                },
                {
                    type: 'links',
                    items: [
                        { to: documentationUrl('/docs/getting-started#quick-start'), label: 'Install the tracker', desc: 'Set up your first project.' },
                        { to: '/pricing', label: 'Compare plans', desc: 'Review Cloud limits and features.' }
                    ]
                }
            ]
        },
        {
            id: 'community',
            heading: 'Run Community locally',
            blocks: [
                {
                    type: 'p',
                    text: 'Install Docker Compose v2. Use the GitHub repository link in the footer to get a WebPulse checkout containing docker-compose.self-host.yml. Reserve local ports 3000, 5173–5175 and 8080. The stack includes PostgreSQL 17, PostgREST and a private gateway.'
                },
                {
                    type: 'ul',
                    items: [
                        'Create an owner-only `.env` file at the repository root. Set `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` and `BILLING_HOLD=true`.',
                        'Generate four independent 32-byte hex strings for `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` and `JWT_SECRET`. Store them securely.',
                        'Set `SELF_HOSTED_ADMIN_EMAIL` and `SELF_HOSTED_ADMIN_PASSWORD` for the first start. Use 16–72 printable ASCII characters without spaces, including upper and lowercase letters, digits and punctuation. Single-quote the password in the file.'
                    ]
                },
                {
                    type: 'code',
                    lang: 'bash',
                    title: 'From the repository root',
                    code: `wp() {
  docker compose -p webpulse-private -f docker-compose.yml -f docker-compose.self-host.yml --profile full "$@"
}
wp config --quiet
wp up -d --build --wait
wp ps
curl -fsS http://localhost:3000/health
curl -fsS http://localhost:3000/api/v1/meta`
                },
                {
                    type: 'p',
                    text: 'Check that cloudMode and billingEnabled are false. Sign in at `http://localhost:5173` and check database access in Settings. Remove the two administrator variables from the file and shell. Run `wp down` followed by `wp up -d --wait` in the same shell. Keep the volume and verify you can sign in again.'
                },
                {
                    type: 'p',
                    text: 'Create a project and authorize a local HTTP test origin. Replace YOUR_TRACKING_ID below and add the snippet on that origin. Open the page and confirm the browser sends the visit to your local API. Check the dashboard for the new visit.'
                },
                {
                    type: 'code',
                    lang: 'markup',
                    title: 'Local HTTP test only',
                    code: `<script defer src="http://localhost:5174/tracker.js"
        data-api="http://localhost:3000/api/v1"
        data-site="YOUR_TRACKING_ID"></script>`
                },
                {
                    type: 'callout',
                    title: 'Before public access',
                    text: 'Keep development servers private. Use static frontend builds, your own HTTPS origins and a trusted proxy. Back up PostgreSQL and uploads separately and rehearse recovery. See docs/self-host-mode.md in your checkout for account management and maintenance. Emailed resets require a mail provider.'
                }
            ]
        },
        {
            id: 'manual-testing',
            heading: 'Test Cloud and Community',
            blocks: [
                {
                    type: 'p',
                    text: 'Open `/api/v1/meta` on the API you plan to test. Use separate browser profiles and databases for each installation. Changing the dashboard URL alone cannot switch modes.'
                },
                {
                    type: 'table',
                    headers: ['Environment', 'What to check'],
                    rows: [
                        ['Cloud on localhost', 'Run the disposable API with EDITION=cloud. Expect cloudMode=true. Sign in with a local account and compare the plan and limits in V1 with Beta access.'],
                        ['Community on localhost', 'Start the private stack above after freeing the local ports. Expect cloudMode=false and billingEnabled=false. Check instance settings and confirm a project survives a restart with the same volume.'],
                        ['Hosted Cloud', 'Use an existing account. Open a project and compare usage and access with your plan. Leave checkout and project settings unchanged.'],
                        ['Your Community host', 'Use your own HTTPS dashboard and API. Verify the tracker sends events only to your API. Check recovery from a backup on an isolated machine.']
                    ]
                },
                {
                    type: 'p',
                    text: 'For a local tracking check, use a fresh project and open one permitted test page. Check the request destination in the Network panel and look for the page in the dashboard. Keep payment tests in a separate Cloud sandbox using Razorpay Test Mode. See docs/manual-testing.md in the repository for the full checklist.'
                }
            ]
        }
    ]
};
