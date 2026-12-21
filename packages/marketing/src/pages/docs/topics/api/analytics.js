import { API_DOMAIN } from '../../../../utils/urls';

export default {
    title: 'Analytics API',
    description: 'Retrieve view counts and project analytics.',
    sections: [
        {
            id: 'count',
            heading: 'GET /analytics/count',
            blocks: [
                {
                    type: 'p',
                    text: 'Get the total view count for a project.'
                },
                {
                    type: 'code',
                    lang: 'bash',
                    title: 'Endpoint',
                    code: `GET ${API_DOMAIN}/api/v1/analytics/count\nx-api-key: YOUR_TRACKING_ID`
                },
                {
                    type: 'code',
                    lang: 'json',
                    title: 'Response',
                    code: `{\n  "count": 1284\n}`
                },
                {
                    type: 'p',
                    text: 'Filter by page path with `url`. The value is matched against page URLs, so a path such as `/pricing` counts views for that page:'
                },
                {
                    type: 'code',
                    lang: 'bash',
                    title: 'Filtered endpoint',
                    code: `GET ${API_DOMAIN}/api/v1/analytics/count?url=/pricing\nx-api-key: YOUR_TRACKING_ID`
                }
            ]
        },
        {
            id: 'overview',
            heading: 'GET /analytics/overview',
            blocks: [
                {
                    type: 'p',
                    text: 'Protected endpoint that returns account-level dashboard statistics: real-time visitors, traffic over time, recent activity, top referrers, unique visitors, device breakdown, and top pages.'
                },
                {
                    type: 'callout',
                    tone: 'info',
                    title: 'Console session required',
                    text: 'This endpoint requires a signed-in console session and backs the WebPulse dashboard. Call it from your backend when you need account-level analytics.'
                }
            ]
        },
        {
            id: 'project',
            heading: 'Project analytics',
            blocks: [
                {
                    type: 'p',
                    text: 'Protected project endpoints return the same class of analytics scoped to a single project:'
                },
                {
                    type: 'table',
                    headers: ['Endpoint', 'Returns'],
                    rows: [
                        ['/analytics/projects/:id/overview', 'Project summary'],
                        ['/analytics/projects/:id/traffic', 'Detailed traffic stats'],
                        ['/analytics/projects/:id/pages', 'Top pages'],
                        ['/analytics/projects/:id/activity', 'Recent activity']
                    ]
                }
            ]
        }
    ]
};
