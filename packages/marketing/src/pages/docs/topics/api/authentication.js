import { API_DOMAIN } from '../../../../utils/urls';

export default {
    title: 'API Authentication',
    description: 'Public tracking IDs versus protected console sessions.',
    sections: [
        {
            id: 'tracking-id-auth',
            heading: 'Tracking ID (public)',
            blocks: [
                {
                    type: 'p',
                    text: 'Public tracking endpoints authenticate with your project tracking ID in the `x-api-key` header:'
                },
                {
                    type: 'code',
                    lang: 'bash',
                    title: 'Header example',
                    code: `GET ${API_DOMAIN}/api/v1/analytics/count\nx-api-key: YOUR_TRACKING_ID`
                },
                {
                    type: 'p',
                    text: 'The tracking ID is public by design — it identifies your project in the browser. Use the same ID for every public call; the rate limiter and your plan usage limits still apply.'
                }
            ]
        },
        {
            id: 'console-auth',
            heading: 'Console session (protected)',
            blocks: [
                {
                    type: 'p',
                    text: 'Endpoints in the `analytics` namespace that return project or account data require a signed-in console session. These are consumed by your WebPulse dashboard and are not meant for client-side browser calls in your applications.'
                },
                {
                    type: 'p',
                    text: 'The session is delivered as an `HttpOnly` cookie by the sign-in endpoint — the token is never returned in a response body and is never readable from page scripts. State-changing calls must also send the `X-Requested-With` header (the CSRF control).'
                },
                {
                    type: 'callout',
                    tone: 'warning',
                    title: 'Security warning',
                    text: 'Never expose console credentials in browser-side JavaScript, public repositories, or client applications. Keep server-side credentials on your server.'
                }
            ]
        },
        {
            id: 'legacy',
            heading: 'Legacy path-based tracking',
            blocks: [
                {
                    type: 'p',
                    text: 'Legacy tracking endpoints accept the tracking ID in the URL path (`/track/:trackingId`). They are maintained for compatibility; new integrations should prefer `POST /track/events` with the `x-api-key` header.'
                }
            ]
        }
    ]
};
