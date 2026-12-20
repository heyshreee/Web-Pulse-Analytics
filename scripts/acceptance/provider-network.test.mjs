import test from 'node:test';
import assert from 'node:assert/strict';
import { checkoutAsset, checkoutAbort, checkoutHeader } from './provider-network.mjs';
import { finish, required } from './verdict.mjs';

const frame = 'https://api.razorpay.com';
const cdn = 'https://checkout-static-next.razorpay.com';
const script = { frame, type: 'script', method: 'GET', scenario: 'success' };

test('only the checkout frame can read the known images or isolate the two optional scripts', () => {
  for (const [target, type, expected] of [
    ['https://unpkg.com/@razorpay/i18nify-js/lib/assets/flags/in.svg', 'image', 'read'],
    [
      'https://rzp-1415-prod-dashboard-activation.s3.ap-south-1.amazonaws.com/fixture/main_logo/logo',
      'image',
      'read',
    ],
    ['https://browser.sentry-cdn.com/7.64.0/bundle.min.js', 'script', 'isolate'],
    ['https://js.stripe.com/v3/', 'script', 'isolate'],
  ]) {
    const request = { ...script, url: new URL(target), type };
    assert.equal(checkoutAsset(request), expected);
    for (const change of [
      { frame: 'http://127.0.0.1:5173' },
      { type: 'fetch' },
      { method: 'POST' },
      { url: new URL(target + '?private=fixture') },
      { url: new URL(target + '/other') },
    ])
      assert.equal(checkoutAsset({ ...request, ...change }), undefined);
  }
});

test('the dismissed-order exception cannot cover a payment, another method or an unexpected network error', () => {
  const request = {
    frame,
    url: new URL(frame + '/v1/standard_checkout/checkout/order/fixture'),
    type: 'xhr',
    method: 'DELETE',
    scenario: 'cancel',
  };
  assert.equal(checkoutAbort(request, 'net::ERR_ABORTED'), 'dismissed order');
  assert.equal(checkoutAbort(request, 'net::ERR_FAILED'), undefined);
  for (const change of [
    { frame: '' },
    { method: 'POST' },
    { scenario: 'success' },
    { scenario: 'failure' },
    { url: new URL(frame + '/v1/standard_checkout/consents') },
  ])
    assert.equal(checkoutAbort({ ...request, ...change }, 'net::ERR_ABORTED'), undefined);
});

test('only cancelled checkout chunks and logo images have known cancellation rules', () => {
  const chunk = { ...script, url: new URL(cdn + '/build/chunks/example.modern.js') };
  assert.equal(checkoutAbort(chunk, 'net::ERR_ABORTED'), 'checkout chunk');
  for (const change of [
    { scenario: null },
    { frame: '' },
    { type: 'xhr' },
    { url: new URL(cdn + '/other.js') },
  ])
    assert.equal(checkoutAbort({ ...chunk, ...change }, 'net::ERR_ABORTED'), undefined);
  assert.equal(checkoutAbort(chunk, 'net::ERR_TIMED_OUT'), undefined);
  const logo = {
    ...script,
    type: 'image',
    url: new URL('https://rzp-1415-prod-dashboard-activation.s3.amazonaws.com/fixture/checkout_logo/image'),
  };
  assert.equal(checkoutAbort(logo, 'net::ERR_ABORTED'), 'checkout logo');
  assert.equal(checkoutAbort({ ...logo, frame: '' }, 'net::ERR_ABORTED'), undefined);
  assert.equal(checkoutAbort({ ...logo, type: 'xhr' }, 'net::ERR_ABORTED'), undefined);
  assert.equal(checkoutAbort(logo, 'net::ERR_FAILED'), undefined);
});

test('provider header notices cannot excuse other SDK or application console errors', () => {
  const message = 'Refused to get unsafe header "request-id"';
  assert.ok(checkoutHeader(new URL(cdn), message));
  assert.ok(!checkoutHeader(new URL('http://127.0.0.1:5173'), message));
  assert.ok(!checkoutHeader(new URL(cdn), message + ' unexpected'));
  assert.ok(!checkoutHeader(new URL(cdn), 'Payment failed'));
});

test('even with every hosted step completed, an external consent 400 fails the verdict', () => {
  const previous = process.exitCode;
  try {
    const result = finish({
      hosted: true,
      edition: 'cloud',
      steps: [
        ...required,
        'Cloud default Nano plan',
        'Nano restricted',
        'Hosted cancel',
        'Hosted failure',
        'Hosted success',
        'Hosted receipt and downgrade',
      ].map((name) => ({ name, ok: true })),
      consoleErrors: [],
      pageErrors: [],
      overflows: [],
      blockedProductionAttempts: [],
      networkFailures: [{ host: 'api.razorpay.com', path: '/v1/standard_checkout/consents', status: 400 }],
    });
    assert.deepEqual(result.missing, []);
    assert.equal(result.passed, false);
    assert.equal(process.exitCode, 1);
  } finally {
    process.exitCode = previous;
  }
});
