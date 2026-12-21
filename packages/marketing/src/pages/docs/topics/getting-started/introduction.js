import { API_DOMAIN, TRACKER_URL } from '../../../../utils/urls';

export default {
    title: 'Getting Started',
    description: 'Set up WebPulse tracking and see your first analytics in minutes.',
    sections: [
        {
            id: 'introduction',
            heading: 'Introduction',
            blocks: [
                {
                    type: 'p',
                    text: 'WebPulse collects website activity — page views and custom events — and makes it available through a real-time dashboard and a small REST API. Everything is tied to a project: a project owns its tracking configuration, its analytics data, and a `tracking ID` used by the tracker and the API.'
                },
                {
                    type: 'p',
                    text: 'This guide covers the core workflow: create a project, add tracking, send events, and view analytics.'
                }
            ]
        },
        {
            id: 'quick-start',
            heading: 'Quick Start',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        {
                            title: 'Create a project',
                            desc: 'Sign in to your WebPulse console and create a project. WebPulse generates a tracking ID for that project, which you will use to configure tracking and authenticate public API requests.'
                        },
                        {
                            title: 'Add the tracker to your website',
                            desc: 'Add the tracking script and initialize it with your tracking ID.',
                            code: {
                                lang: 'html',
                                code: `<script src="${TRACKER_URL}" data-api="${API_DOMAIN}/api/v1"></script>\n<script>\n  tracker('init', 'YOUR_TRACKING_ID');\n  tracker('track', 'page_view');\n</script>`
                            }
                        },
                        {
                            title: 'Open your dashboard',
                            desc: 'Once events arrive, your project overview in the console shows real-time visitors, page views, referrers, devices, and top pages.'
                        },
                        {
                            title: 'Query analytics by API (optional)',
                            desc: 'Retrieve view counts directly from your backend.',
                            code: {
                                lang: 'bash',
                                code: `curl "${API_DOMAIN}/api/v1/analytics/count?url=/pricing" \\\n  -H "x-api-key: YOUR_TRACKING_ID"`
                            }
                        }
                    ]
                },
                {
                    type: 'callout',
                    tone: 'info',
                    title: 'Deployed domain',
                    text: `Replace ${API_DOMAIN} with the API domain your deployment actually uses before pointing production traffic at it.`
                }
            ]
        },
        {
            id: 'concepts',
            heading: 'Concepts',
            blocks: [
                {
                    type: 'ul',
                    items: [
                        '`Tracking ID` — a public identifier for your project. The tracking script and the public API use it (as the `x-api-key` header) to attribute events to a project.',
                        '`Events` — the unit of tracking. A page view (`page_view`) is the default; you can also send custom events.',
                        '`Sessions` — visitors are grouped into sessions so activity can be understood as visits, not an undifferentiated stream of events.',
                        '`Allowed origins` — restrict browser-based tracking to domains you approve in your project settings.',
                        '`Console credentials` — protected project and account credentials for authenticated (server-side) requests. Never ship these to the browser.'
                    ]
                }
            ]
        }
    ]
};
