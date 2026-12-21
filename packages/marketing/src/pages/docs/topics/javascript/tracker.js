import { API_DOMAIN } from '../../../../utils/urls';

export default {
    title: 'JavaScript Tracker',
    description: 'Integrate WebPulse into your frontend with a single function.',
    sections: [
        {
            id: 'tracker',
            heading: 'The tracker function',
            blocks: [
                {
                    type: 'p',
                    text: `Loading \`${API_DOMAIN}/api/v1/track/script.js\` exposes a global \`window.tracker\` function with two commands:`
                },
                {
                    type: 'code',
                    lang: 'javascript',
                    code: `tracker('init', 'YOUR_TRACKING_ID');\ntracker('track', 'page_view');`
                },
                {
                    type: 'p',
                    text: '`init` sets the tracking ID for subsequent calls; `track` sends an event.'
                }
            ]
        },
        {
            id: 'configuration',
            heading: 'Configuration',
            blocks: [
                {
                    type: 'ul',
                    items: [
                        '`Script URL` — load the tracker from `' + API_DOMAIN + '/api/v1/track/script.js` (use your deployment\'s domain).',
                        '`Initialization` — call `init` with your tracking ID before tracking events.',
                        '`Auto-init` — when the tracking ID is included in the script URL (`/track/:trackingId/script.js`), the tracker initializes itself and sends a `page_view` on load.',
                        '`Transport` — events are sent with `navigator.sendBeacon` when available, falling back to `fetch` with `keepalive`.'
                    ]
                }
            ]
        },
        {
            id: 'events',
            heading: 'Events',
            blocks: [
                {
                    type: 'p',
                    text: 'Every event carries `event`, `url` (from `window.location.href`), `referrer` (from `document.referrer`), and your user agent. Pass extra fields as the third argument; they merge into the payload sent to the API.'
                },
                {
                    type: 'code',
                    lang: 'javascript',
                    code: `tracker('init', 'YOUR_TRACKING_ID');\ntracker('track', 'page_view');\ntracker('track', 'pricing_cta_clicked', { plan: 'pro' });`
                },
                {
                    type: 'callout',
                    tone: 'warning',
                    title: 'Stored fields',
                    text: 'Only `url`, `referrer`, and `title` are persisted. The event name and extra fields are accepted but not stored today.'
                }
            ]
        }
    ]
};
