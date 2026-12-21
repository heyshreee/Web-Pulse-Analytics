export default {
    title: 'Add WebPulse to a React application',
    description: 'Track route changes and events in a Single Page App.',
    sections: [
        {
            id: 'react-spa',
            heading: 'Tracking in an SPA',
            blocks: [
                {
                    type: 'p',
                    text: 'Single Page Apps don\'t reload the page on navigation, so a one-time page load doesn\'t capture every view. The common pattern is to load the tracker once and send `page_view` whenever the route changes.'
                }
            ]
        },
        {
            id: 'setup',
            heading: 'Setup',
            blocks: [
                {
                    type: 'p',
                    text: 'Add the tracking script to `index.html`, then send a view on every route change:'
                },
                {
                    type: 'code',
                    lang: 'jsx',
                    title: 'usePageTracking',
                    code: `import { useEffect } from 'react';\nimport { useLocation } from 'react-router-dom';\n\nexport default function usePageTracking() {\n  const { pathname } = useLocation();\n\n  useEffect(() => {\n    window.tracker('init', 'YOUR_TRACKING_ID');\n    window.tracker('track', 'page_view');\n  }, [pathname]);\n}`
                },
                {
                    type: 'p',
                    text: 'Call `usePageTracking()` once in your root component so every navigation sends a `page_view`.'
                }
            ]
        },
        {
            id: 'react-custom',
            heading: 'Custom events from React',
            blocks: [
                {
                    type: 'p',
                    text: 'Fire custom events from handlers. Ensure `init` has been called before tracking events.'
                },
                {
                    type: 'code',
                    lang: 'jsx',
                    code: `<button\n  onClick={() => window.tracker('track', 'cta_clicked', { section: 'pricing' })}\n>\n  Get started\n</button>`
                }
            ]
        }
    ]
};
