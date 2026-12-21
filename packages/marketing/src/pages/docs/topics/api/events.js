import { API_DOMAIN } from '../../../../utils/urls';

export default {
    title: 'Track Events API',
    description: 'Send page views and custom events',
    sections: [
        {
            id: 'track-events',
            heading: 'POST /track/events',
            blocks: [
                {
                    type: 'p',
                    text: 'Send a single tracking event to WebPulse.'
                },
                {
                    type: 'code',
                    lang: 'bash',
                    title: 'Endpoint',
                    code: `POST ${API_DOMAIN}/api/v1/track/events\nx-api-key: YOUR_TRACKING_ID\nContent-Type: application/json`
                },
                {
                    type: 'code',
                    lang: 'json',
                    title: 'Request body',
                    code: `{\n  "event": "page_view",\n  "url": "https://example.com/pricing",\n  "referrer": "https://google.com",\n  "title": "Pricing — Example"\n}`
                },
                {
                    type: 'p',
                    text: 'Parameters:'
                },
                {
                    type: 'table',
                    headers: ['Parameter', 'Type', 'Description'],
                    rows: [
                        ['event', 'string', 'Event name, e.g. `page_view`. Accepted on the wire, but not stored today.'],
                        ['url', 'string', 'Page URL the event occurred on'],
                        ['referrer', 'string', 'Referring URL, if any'],
                        ['title', 'string', 'Optional page title'],
                        ['userAgent', 'string', 'Optional user agent; defaults to the request header']
                    ]
                },
                {
                    type: 'callout',
                    tone: 'warning',
                    title: 'Stored fields',
                    text: 'Of the fields in the table above, `url`, `referrer`, and `title` are persisted. The event name and any extra fields in the request body are accepted on the wire but are not stored today.'
                },
                {
                    type: 'code',
                    lang: 'json',
                    title: 'Response',
                    code: `{ "success": true }`
                },
                {
                    type: 'p',
                    text: 'Server-side processing: known bots are filtered, rapid duplicate hits on the same visitor key are dropped, the hit is credited to the project\'s monthly usage, and a visitor record plus a page view are stored.'
                }
            ]
        },
        {
            id: 'legacy-track',
            heading: 'Legacy: POST /track/:trackingId',
            blocks: [
                {
                    type: 'p',
                    text: 'A compatibility endpoint that sends the tracking ID in the URL path instead of the `x-api-key` header.'
                },
                {
                    type: 'code',
                    lang: 'bash',
                    title: 'Endpoint',
                    code: `POST ${API_DOMAIN}/api/v1/track/YOUR_TRACKING_ID`
                }
            ]
        }
    ]
};
