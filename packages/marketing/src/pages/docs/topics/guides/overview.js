import { documentationUrl } from '@webpulse/utilities';
import { API_DOMAIN, TRACKER_URL } from '../../../../utils/urls';

export default {
    title: 'Developer Guides',
    description: 'Practical guides for integrating WebPulse.',
    sections: [
        {
            id: 'guides',
            heading: 'Guides',
            blocks: [
                {
                    type: 'p',
                    text: 'Step-by-step guides for common integration scenarios.'
                },
                {
                    type: 'links',
                    items: [
                        { to: documentationUrl('/docs/guides/react'), label: 'Add WebPulse to a React application', desc: 'Track route changes and custom interactions in a Single Page App.' },
                        { to: documentationUrl('/docs/guides#javascript-website'), label: 'Add WebPulse to a JavaScript website', desc: 'Plain-JS setup for page views and interaction events.' },
                        { to: documentationUrl('/docs/guides#custom-events'), label: 'Track custom events end to end', desc: 'From tracker call to your project activity feed.' },
                        { to: documentationUrl('/docs/guides#analytics-api'), label: 'Query analytics through the API', desc: 'Retrieve counts and account-level analytics.' }
                    ]
                }
            ]
        },
        {
            id: 'javascript-website',
            heading: 'Add WebPulse to a JavaScript website',
            blocks: [
                {
                    type: 'p',
                    text: 'Add the tracker and initialize it once, then fire events on user interaction:'
                },
                {
                    type: 'code',
                    lang: 'html',
                    title: 'index.html',
                    code: `<script src="${TRACKER_URL}" data-api="${API_DOMAIN}/api/v1"></script>\n<script>\n  tracker('init', 'YOUR_TRACKING_ID');\n  tracker('track', 'page_view');\n\n  document.getElementById('download').addEventListener('click', () => {\n    tracker('track', 'download_clicked', { version: 'v2' });\n  });\n</script>`
                }
            ]
        },
        {
            id: 'custom-events',
            heading: 'Track custom events end to end',
            blocks: [
                {
                    type: 'p',
                    text: 'Custom events start as a tracker call and end in your project activity:'
                },
                {
                    type: 'code',
                    lang: 'javascript',
                    code: `tracker('init', 'YOUR_TRACKING_ID');\ntracker('track', 'download_clicked', { version: 'v2' });`
                },
                {
                    type: 'p',
                    text: 'Custom events count toward your monthly usage the same way page views do, and they appear in your project activity feed.'
                }
            ]
        },
        {
            id: 'analytics-api',
            heading: 'Query analytics through the API',
            blocks: [
                {
                    type: 'code',
                    lang: 'bash',
                    title: 'Public endpoints',
                    code: `# Total views\ncurl "${API_DOMAIN}/api/v1/analytics/count" \\\n  -H "x-api-key: YOUR_TRACKING_ID"\n\n# Views for one page\ncurl "${API_DOMAIN}/api/v1/analytics/count?url=/pricing" \\\n  -H "x-api-key: YOUR_TRACKING_ID"`
                },
                {
                    type: 'p',
                    text: 'For richer account-level analytics, authenticate with a console session and call `/analytics/overview`, or the project-scoped `/analytics/projects/:id/*` endpoints, from your backend.'
                }
            ]
        }
    ]
};
