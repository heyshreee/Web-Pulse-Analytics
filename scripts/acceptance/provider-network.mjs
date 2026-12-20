// Only the real checkout frame can request these optional resources. Never
// forward its error reports or load a second payment SDK during netbanking.
const checkout = 'https://api.razorpay.com';
const cdn = 'https://checkout-static-next.razorpay.com';
const isolated = new Set([
  'https://browser.sentry-cdn.com/7.64.0/bundle.min.js',
  'https://js.stripe.com/v3/',
]);
const logos = new Set([
  'https://rzp-1415-prod-dashboard-activation.s3.ap-south-1.amazonaws.com',
  'https://rzp-1415-prod-dashboard-activation.s3.amazonaws.com',
]);

export function checkoutAsset({ url, frame, method, type }) {
  if (frame !== checkout || method !== 'GET') return;
  if (type === 'script' && isolated.has(url.href)) return 'isolate';
  if (type !== 'image' || url.search || url.username || url.password) return;
  if (url.href === 'https://unpkg.com/@razorpay/i18nify-js/lib/assets/flags/in.svg') return 'read';
  if (logos.has(url.origin) && /^\/[\w-]+\/(main|checkout)_logo\/[\w-]+$/.test(url.pathname)) return 'read';
}

export function checkoutAbort({ url, frame, method, type, scenario }, error) {
  if (error !== 'net::ERR_ABORTED' || !scenario) return;
  if (
    frame === checkout &&
    method === 'DELETE' &&
    type === 'xhr' &&
    scenario === 'cancel' &&
    url.origin === checkout &&
    /^\/v1\/standard_checkout\/checkout\/order\/[a-zA-Z0-9_-]+$/.test(url.pathname)
  )
    return 'dismissed order';
  if (method !== 'GET') return;
  if (
    frame === checkout &&
    type === 'script' &&
    url.origin === cdn &&
    /^\/build\/chunks\/[^/]+\.modern\.js$/.test(url.pathname)
  )
    return 'checkout chunk';
  if (
    frame === checkout &&
    type === 'image' &&
    logos.has(url.origin) &&
    /^\/[\w-]+\/checkout_logo\/[\w-]+$/.test(url.pathname)
  )
    return 'checkout logo';
}

export function checkoutHeader(source, message) {
  return (
    source.origin === cdn &&
    /^Refused to get unsafe header "(request-id|x-rtb-fingerprint-id)"$/.test(message)
  );
}
