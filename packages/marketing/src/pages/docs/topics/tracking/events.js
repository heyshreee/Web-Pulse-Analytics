export default {
    title: 'Custom Events',
    description: 'Send events beyond page views.',
    sections: [
        {
            id: 'custom-events',
            heading: 'Custom Events',
            blocks: [
                {
                    type: 'p',
                    text: 'Besides page views, the tracker can send any named event:'
                },
                {
                    type: 'code',
                    lang: 'javascript',
                    code: `tracker('track', 'signup_form_viewed');`
                },
                {
                    type: 'p',
                    text: 'Pass extra data as a third argument; the tracker merges it into the payload sent to the API:'
                },
                {
                    type: 'code',
                    lang: 'javascript',
                    code: `tracker('track', 'pricing_cta_clicked', { plan: 'pro', source: 'footer' });`
                },
                {
                    type: 'callout',
                    tone: 'warning',
                    title: 'Stored fields',
                    text: 'Only `url`, `referrer`, and `title` are persisted. The event name and any additional fields are accepted on the wire but are not stored today.'
                },
                {
                    type: 'p',
                    text: 'Custom events follow the same path as page views: they are subject to bot filtering, duplicate protection, and your monthly usage limits.'
                }
            ]
        }
    ]
};
