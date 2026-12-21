import { API_DOMAIN } from '../../../../utils/urls';

export default {
    title: 'API Reference',
    description: 'Send events and retrieve analytics programmatically.',
    sections: [
        {
            id: 'overview',
            heading: 'Overview',
            blocks: [
                {
                    type: 'p',
                    text: `The WebPulse API is a REST API served under the \`/api/v1\` prefix. The base URL is \`${API_DOMAIN}\` — replace it with the API domain your deployment uses before pointing production traffic at it.`
                },
                {
                    type: 'p',
                    text: 'There is no public WebSocket API at this time. Real-time updates are consumed through the WebPulse console.'
                },
                {
                    type: 'p',
                    text: 'Two access levels exist:'
                },
                {
                    type: 'ul',
                    items: [
                        '`Public (tracking ID)` — the tracker and public endpoints authenticate with your project\'s tracking ID. Safe to send from the browser.',
                        '`Console session (protected)` — project and account endpoints require a signed-in console session. These back the dashboard and should not be called from client-side code in your applications.'
                    ]
                }
            ]
        },
        {
            id: 'endpoints',
            heading: 'Endpoints',
            blocks: [
                {
                    type: 'p',
                    text: 'Public endpoints:'
                },
                {
                    type: 'table',
                    headers: ['Method', 'Path', 'Auth', 'Description'],
                    rows: [
                        ['POST', '/track/events', 'x-api-key', 'Send a page view or custom event'],
                        ['GET', '/track/script.js', '—', 'Tracking script'],
                        ['POST', '/track/:trackingId', 'path ID (legacy)', 'Send an event with the ID in the URL'],
                        ['GET', '/track/:trackingId', 'path ID (legacy)', 'View count for a project'],
                        ['GET', '/analytics/count', 'x-api-key', 'View count, optionally filtered by URL']
                    ]
                },
                {
                    type: 'callout',
                    tone: 'info',
                    title: 'Legacy vs standard',
                    text: 'New integrations should use the standard endpoints (`POST /track/events`, `GET /analytics/count`). The path-based `/track/:trackingId` endpoints exist for compatibility.'
                },
                {
                    type: 'p',
                    text: 'Authenticated console endpoints (used by the WebPulse dashboard):'
                },
                {
                    type: 'table',
                    headers: ['Method', 'Path', 'Description'],
                    rows: [
                        ['GET', '/analytics/overview', 'Dashboard overview stats'],
                        ['GET', '/analytics/projects/:id/overview', 'Project overview stats'],
                        ['GET', '/analytics/projects/:id/traffic', 'Detailed traffic stats'],
                        ['GET', '/analytics/projects/:id/pages', 'Top pages'],
                        ['GET', '/analytics/projects/:id/activity', 'Recent project activity']
                    ]
                }
            ]
        },
        {
            id: 'errors',
            heading: 'Errors',
            blocks: [
                {
                    type: 'p',
                    text: 'Errors use a consistent shape:'
                },
                {
                    type: 'code',
                    lang: 'json',
                    title: 'Error response',
                    code: `{\n  "success": false,\n  "error": "Invalid API key",\n  "code": "INVALID_API_KEY"\n}`
                },
                {
                    type: 'p',
                    text: '`code` is a machine-readable error code when available:'
                },
                {
                    type: 'table',
                    headers: ['Status', 'Code', 'Meaning'],
                    rows: [
                        ['400', 'BAD_REQUEST', 'Malformed request or invalid parameters'],
                        ['401', 'UNAUTHORIZED', 'Missing or invalid authentication'],
                        ['401', 'INVALID_API_KEY', 'Tracking ID not recognized'],
                        ['403', 'FORBIDDEN', 'Project disabled or origin not allowed'],
                        ['403', 'LIMIT_EXCEEDED', 'Plan usage limit reached'],
                        ['404', 'NOT_FOUND', 'Route, project, or resource not found'],
                        ['429', '—', 'Too many requests (rate limit)']
                    ]
                },
                {
                    type: 'p',
                    text: 'Tracking endpoints return `{ "success": true }` on success; see the Track Events and Analytics references for their response bodies.'
                }
            ]
        }
    ]
};
