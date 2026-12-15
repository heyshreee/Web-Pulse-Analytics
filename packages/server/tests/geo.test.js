import test from 'node:test';
import assert from 'node:assert/strict';
import { getHighAccuracyGeo } from '../src/services/geo.service.js';

test('location enrichment caches successful lookups and falls back on outage', async t => {
    const request = t.mock.method(globalThis, 'fetch', async url => {
        if (url.endsWith('/192.0.2.2')) return new Response(null, { status: 503 });
        return Response.json({ success: true, country: 'India', country_code: 'IN', latitude: 0, longitude: 0 });
    });
    const result = await getHighAccuracyGeo('192.0.2.1');
    assert.equal(result.countryCode, 'IN');
    assert.equal(result.lat, 0);
    assert.deepEqual(await getHighAccuracyGeo('192.0.2.1'), result);
    assert.equal(request.mock.callCount(), 1);
    assert.equal((await getHighAccuracyGeo('192.0.2.2')).countryCode, 'XX');
});
