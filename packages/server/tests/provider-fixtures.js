// Only intercept the external provider boundaries. Requests to the Express
// server still pass through the real network stack and application middleware.
import { after } from 'node:test';
const original = globalThis.fetch;
globalThis.fetch = (input, options) => {
    const url = new URL(input.url || input);
    switch (url.hostname) {
        case 'api.ipify.org': return Promise.resolve(Response.json({ ip: '192.0.2.1' }));
        case 'ipwho.is': return Promise.resolve(Response.json({ success: false }));
        case 'oauth2.googleapis.com': return Promise.resolve(Response.json({ error: 'invalid_token' }, { status: 400 }));
        case 'api.telegram.org': return Promise.resolve(Response.json({ ok: true, result: { message_id: 1 } }));
        default: return original(input, options);
    }
};
after(() => { globalThis.fetch = original; });
