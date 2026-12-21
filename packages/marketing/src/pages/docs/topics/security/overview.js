export default {
    title: 'Security Guide',
    description: 'Integrate analytics without exposing secrets.',
    sections: [
        {
            id: 'api-keys',
            heading: 'API keys & credentials',
            blocks: [
                {
                    type: 'p',
                    text: 'WebPulse has two kinds of credentials:'
                },
                {
                    type: 'ul',
                    items: [
                        '`Tracking ID` — public. Identifies your project for tracking; safe in the browser; sent as `x-api-key`.',
                        '`Console credentials` — protected. Authorize account and project endpoints; never ship these to the browser.'
                    ]
                }
            ]
        },
        {
            id: 'allowed-origins',
            heading: 'Allowed origins',
            blocks: [
                {
                    type: 'p',
                    text: 'Project settings let you restrict browser-based tracking to approved origins. Tracking requests from origins outside the allow-list are rejected.'
                },
                {
                    type: 'ul',
                    items: [
                        'The allow-list is applied on every tracking endpoint, including `POST /api/v1/track/events`.',
                        'It is not applied to requests that carry no browser `Origin` header — the check is an abuse control, not authentication.'
                    ]
                },
                {
                    type: 'callout',
                    tone: 'warning',
                    title: 'Not authentication',
                    text: 'Allowed origins are an abuse-control mechanism, not authentication. The tracking ID itself is public — anyone can read it from your page, and a client that sends no `Origin` header is never origin-checked.'
                }
            ]
        },
        {
            id: 'best-practices',
            heading: 'Best practices',
            blocks: [
                {
                    type: 'ul',
                    items: [
                        'Serve tracking and API traffic over HTTPS.',
                        'Keep console and account credentials server-side, in environment variables or a secret manager.',
                        'Prefer the `x-api-key` header endpoints for client-side integration.',
                        'Review committed code and public repositories for leaked console credentials (the public tracking ID is fine to commit as a client-side constant).',
                        'Set allowed origins to your site\'s domains before running heavy browser tracking.',
                        'Monitor your monthly usage so integrations never hit `LIMIT_EXCEEDED` unexpectedly.'
                    ]
                }
            ]
        }
    ]
};
