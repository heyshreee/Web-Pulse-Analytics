import { API_DOMAIN, TRACKER_URL } from '../../../../utils/urls';

export default {
    title: 'Tracking',
    description: 'Collect page views and custom events from your website.',
    sections: [
        {
            id: 'installation',
            heading: 'Installation',
            blocks: [
                {
                    type: 'p',
                    text: 'Add the WebPulse tracker to your page with a single script tag and configure it with your tracking ID:'
                },
                {
                    type: 'code',
                    lang: 'html',
                    title: 'Tracking snippet',
                    code: `<script src="${TRACKER_URL}" data-api="${API_DOMAIN}/api/v1"></script>\n<script>\n  tracker('init', 'YOUR_TRACKING_ID');\n  tracker('track', 'page_view');\n</script>`
                },
                {
                    type: 'p',
                    text: 'Place the snippet on every page you want to track. The tracker is a small standalone function with no dependencies; it sends events with `navigator.sendBeacon` when available and falls back to `fetch` with `keepalive`.'
                },
                {
                    type: 'callout',
                    tone: 'info',
                    title: 'Served from your API',
                    text: `The tracking script is served at ${TRACKER_URL}. Replace the domain with the one your deployment actually uses.`
                }
            ]
        },
        {
            id: 'tracking-id',
            heading: 'Tracking ID',
            blocks: [
                {
                    type: 'p',
                    text: 'Every project has a tracking ID shown in the project settings. It identifies the project whenever events are sent.'
                },
                {
                    type: 'p',
                    text: 'The tracking ID is **public**: it travels in the browser and in API request headers. Treat it as an identifier, never a secret. Requests made with it are still subject to your plan usage limits and, for browser tracking, allowed-origin checks.'
                },
                {
                    type: 'ul',
                    items: [
                        'Tracker: passed to `tracker(\'init\', ...)`.',
                        'REST API: sent as the `x-api-key` header.',
                        'Legacy endpoints: embedded in the URL path (`/track/:trackingId`).'
                    ]
                }
            ]
        },
        {
            id: 'page-views',
            heading: 'Page Views',
            blocks: [
                {
                    type: 'p',
                    text: '`tracker(\'track\', \'page_view\')` records a page view. The tracker automatically attaches the page URL, the referring document, and the visitor\'s user agent.'
                },
                {
                    type: 'ul',
                    items: [
                        '`url` — the page\'s current URL.',
                        '`referrer` — the referring document, if any.',
                        '`userAgent` — the visitor\'s browser user agent.'
                    ]
                },
                {
                    type: 'p',
                    text: 'The view is counted against your monthly view allowance and appears in your project analytics. WebPulse filters known bots and de-duplicates rapid repeat hits on the same visitor key.'
                }
            ]
        },
        {
            id: 'sessions',
            heading: 'Sessions',
            blocks: [
                {
                    type: 'p',
                    text: 'WebPulse groups visitor activity into sessions so you can reason about visits rather than an undifferentiated event stream. Sessions are derived server-side from the visitor key produced for a request (based on the visitor\'s IP, user agent, and your project).'
                },
                {
                    type: 'p',
                    text: 'Sessions appear throughout the console: live visitors, project activity, and the analytics overview. Repeated activity from the same visitor refreshes their session instead of creating a new one.'
                }
            ]
        }
    ]
};
