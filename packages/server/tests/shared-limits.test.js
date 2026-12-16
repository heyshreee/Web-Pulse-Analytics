import test from 'node:test';
import assert from 'node:assert/strict';
import { sharedLimit } from '../src/services/sharedLimits.js';

const config = { WP_REDIS_REST_URL: 'https://example.invalid', WP_REDIS_REST_TOKEN: 'dummy' };
test('shared limits separate API and ingestion keys and send only hashed identifiers', async () => {
    const commands = [];
    const request = async (_, init) => {
        commands.push(JSON.parse(init.body));
        return Response.json({ result: [0, 0, 7] });
    };
    for (const burst of [0, 20]) {
        const result = await sharedLimit('private-id', 10, burst, config, request);
        assert.equal(result.allowed, false);
        assert.equal(result.retryAfterSec, 7);
    }
    assert.notEqual(commands[0][3], commands[1][3]);
    assert.equal(JSON.stringify(commands).includes('private-id'), false);
    assert.equal(sharedLimit('a', 1, 0, {}), null);
});

test('incomplete configuration, outage or invalid store response never grants quota', async () => {
    for (const response of [Response.json({ result: [1] }), new Response(null, { status: 503 })]) {
        await assert.rejects(sharedLimit('a', 1, 0, config, async () => response), /unavailable/);
    }
    await assert.rejects(sharedLimit('a', 1, 0, { WP_REDIS_REST_TOKEN: 'dummy' }), /unavailable/);
});

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dummy-test-key';
process.env.SUPABASE_URL = 'https://example.invalid';
process.env.SUPABASE_SERVICE_KEY = 'dummy';
delete process.env.WP_REDIS_REST_URL;
delete process.env.WP_REDIS_REST_TOKEN;
const { pruneIdleLimits, consumeIngestionToken } = await import('../src/middlewares/rateLimiter.js');
test('cleanup preserves active buckets and expires idle ones', () => {
    consumeIngestionToken({ bucketKey: 'a', now: 1 });
    consumeIngestionToken({ bucketKey: 'b', now: 50000 });
    assert.equal(pruneIdleLimits(60001), 1);
    assert.equal(pruneIdleLimits(110000), 0);
});
