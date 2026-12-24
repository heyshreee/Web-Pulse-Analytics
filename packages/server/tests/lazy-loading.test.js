import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET ||= 'lazy-load-test-jwt-secret-0123456789';
process.env.SUPABASE_URL ||= 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_KEY ||= 'lazy-load-test-service-key';

test('dashboard coordinates use no remote provider even on a cold read', async (t) => {
  const { getDashboardCoordinates } = await import('../src/services/geo.service.js');
  const remote = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected remote request'); });
  const coordinates = await getDashboardCoordinates('8.8.8.8');
  assert.equal(typeof coordinates.lat, 'number');
  assert.equal(typeof coordinates.lng, 'number');
  assert.deepEqual(await getDashboardCoordinates('127.0.0.1'), { lat: null, lng: null });
  assert.equal(remote.mock.callCount(), 0);
});

test('lazy-loaded GeoIP fallback handles first use and concurrent calls when remote provider fails', async (t) => {
  const { getHighAccuracyGeo } = await import('../src/services/geo.service.js');

  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Remote provider unreachable');
  });

  const results = await Promise.all([
    getHighAccuracyGeo('8.8.8.8'),
    getHighAccuracyGeo('8.8.4.4'),
    getHighAccuracyGeo('1.1.1.1'),
  ]);

  assert.equal(results.length, 3);
  for (const geo of results) {
    assert.ok(geo && typeof geo.countryCode === 'string', 'GeoIP fallback should resolve countryCode');
  }
});

test('lazy-loaded PDFKit receipt generator handles first use, streaming, and concurrent calls', async () => {
  const { default: ReceiptService } = await import('../src/services/receipt.service.js');
  const payment = {
    id: 'pay_test_lazy_123',
    amount: 69900,
    currency: 'INR',
    method: 'upi',
    created_at: 1700000000,
    notes: { planId: 'pro' },
  };
  const user = { name: 'Lazy Test', email: 'lazy@example.org' };

  const buffers = await Promise.all([
    ReceiptService.generatePDFBuffer(payment, user),
    ReceiptService.generatePDFBuffer(payment, user),
  ]);

  for (const buf of buffers) {
    assert.ok(Buffer.isBuffer(buf) && buf.subarray(0, 4).toString('utf8') === '%PDF', 'Must emit valid PDF bytes');
  }

  const stream = new PassThrough();
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    stream.on('data', (c) => chunks.push(c));
    stream.on('end', resolve);
    stream.on('error', reject);
  });
  await ReceiptService.generateReceipt(payment, user, stream);
  await done;
  assert.equal(Buffer.concat(chunks).subarray(0, 4).toString('utf8'), '%PDF');
});

test('lazy-loaded Google OAuth and Cloudinary modules resolve cleanly and fail safely on invalid input', async () => {
  const authCtrl = await import('../src/controllers/auth.controller.js');
  const userCtrl = await import('../src/controllers/user.controller.js');

  assert.equal(typeof authCtrl.googleLogin, 'function');
  assert.equal(typeof userCtrl.updateAvatar, 'function');

  // Verify googleLogin rejects missing token cleanly without crashing lazy loader
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  await new Promise((resolve) => {
    authCtrl.googleLogin({ body: {} }, res, (err) => {
      assert.equal(err?.statusCode, 400);
      resolve();
    });
  });

  // Verify updateAvatar rejects missing file cleanly without loading/failing Cloudinary
  await new Promise((resolve) => {
    userCtrl.updateAvatar({ user: { id: 'u1' } }, res, (err) => {
      assert.equal(err?.statusCode, 400);
      resolve();
    });
  });

  // Verify Cloudinary dynamic import resolves cleanly on concurrent imports
  const [c1, c2] = await Promise.all([import('cloudinary'), import('cloudinary')]);
  assert.equal(Boolean(c1.v2 || c1.default?.v2), true);
  assert.equal(c1.v2, c2.v2);
});

test('lazy-loaded Razorpay respects env configuration and instantiates cleanly with test keys', async () => {
  const { default: razorpayClient } = await import('../src/config/razorpay.js');
  const { env } = await import('../src/config/env.js');
  if (env.deployment.billingEnabled) {
    assert.equal(typeof razorpayClient?.orders?.create, 'function');
  } else {
    assert.equal(razorpayClient, null);
  }

  const { default: Razorpay } = await import('razorpay');
  const instance = new Razorpay({ key_id: 'rzp_test_dummy123', key_secret: 'rzp_test_secret123' });
  assert.equal(typeof instance.orders?.create, 'function');
});
