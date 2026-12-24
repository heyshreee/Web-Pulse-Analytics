import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

Object.assign(process.env, {
  NODE_ENV: 'test',
  CLOUD_MODE: 'false',
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_SERVICE_KEY: 'dummy',
  JWT_SECRET: 'dummy-local-secret-00000000000000',
  RESEND_API_KEY: 're_test_local_boundary_000000',
  RESEND_FROM_EMAIL: 'noreply@example.test',
  FRONTEND_URL: 'http://localhost:5173',
});

const { default: EmailService } = await import('../src/services/email.service.js');

const SECRET_EMAIL = 'sensitive-recipient@example.test';
const SECRET_OTP = '847291';
const SECRET_LINK = 'http://localhost:5173/reset-password?token=super-secret-reset-token';
const SECRET_PAYMENT_ID = randomUUID();
const SECRET_META = 'x-internal-session-secret-9988';
const SECRET_BODY = 'Secret contact message body';

function captureConsole(t) {
  const captured = [];
  for (const level of ['log', 'info', 'warn', 'error']) {
    t.mock.method(console, level, (...args) => {
      const rendered = args
        .map((arg) => (arg instanceof Error ? `${arg.name}: ${arg.message}\n${arg.stack || ''}` : String(arg)))
        .join(' ');
      captured.push({ level, rendered });
    });
  }
  return () => captured.map((entry) => `[${entry.level}] ${entry.rendered}`).join('\n');
}

function assertNoLeaks(combined) {
  assert.doesNotMatch(combined, /sensitive-recipient@example\.test/);
  assert.doesNotMatch(combined, /847291/);
  assert.doesNotMatch(combined, /super-secret-reset-token/);
  assert.equal(combined.includes(SECRET_PAYMENT_ID), false, 'Payment ID appeared in logs');
  assert.doesNotMatch(combined, /x-internal-session-secret-9988/);
  assert.doesNotMatch(combined, /Secret contact message body/);
}

test('EmailService succeeds via controlled provider boundary without leaking sensitive data', async (t) => {
  const readLogs = captureConsole(t);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1;
    return new Response(JSON.stringify({ id: `email_ok_${calls}` }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  const verification = await EmailService.sendVerificationEmail(SECRET_EMAIL, SECRET_OTP, 'Alice');
  const reset = await EmailService.sendPasswordResetEmail(SECRET_EMAIL, SECRET_LINK);
  const paymentOk = await EmailService.sendPaymentSuccessEmail(SECRET_EMAIL, 'Pro', 499, SECRET_PAYMENT_ID, '2026-12-19', 'Alice');
  const downgraded = await EmailService.sendPlanDowngradedEmail(SECRET_EMAIL, 'Nano', '2026-12-19', 'Alice');
  const receipt = await EmailService.sendReceiptEmail(SECRET_EMAIL, Buffer.from('%PDF-'), SECRET_PAYMENT_ID, 'Alice');
  const contact = await EmailService.sendContactRequest({
    name: 'Alice',
    email: SECRET_EMAIL,
    subject: 'Help',
    message: SECRET_BODY,
  });

  assert.equal(verification?.id, 'email_ok_1');
  assert.equal(reset?.id, 'email_ok_2');
  assert.equal(paymentOk?.id, 'email_ok_3');
  assert.equal(downgraded?.id, 'email_ok_4');
  assert.equal(receipt?.id, 'email_ok_5');
  assert.equal(contact?.id, 'email_ok_6');
  assert.equal(calls, 6);
  assertNoLeaks(readLogs());
});

test('EmailService sanitizes provider rejections containing email, reset URL, OTP, and metadata', async (t) => {
  const readLogs = captureConsole(t);
  t.mock.method(globalThis, 'fetch', async () =>
    new Response(
      JSON.stringify({
        statusCode: 422,
        name: 'validation_error',
        message: `Rejected ${SECRET_EMAIL} otp=${SECRET_OTP} link=${SECRET_LINK} payment=${SECRET_PAYMENT_ID} meta=${SECRET_META} body=${SECRET_BODY}`,
      }),
      { status: 422, headers: { 'content-type': 'application/json' } }
    )
  );

  assert.equal(await EmailService.sendVerificationEmail(SECRET_EMAIL, SECRET_OTP, 'Alice'), null);
  assert.equal(await EmailService.sendPasswordResetEmail(SECRET_EMAIL, SECRET_LINK), null);
  assert.equal(await EmailService.sendPaymentSuccessEmail(SECRET_EMAIL, 'Pro', 499, SECRET_PAYMENT_ID, '2026-12-19', 'Alice'), null);
  assert.equal(await EmailService.sendPaymentFailedEmail(SECRET_EMAIL, 499, '2026-12-19', 'Alice'), null);
  assert.equal(await EmailService.sendNewLoginEmail(SECRET_EMAIL, { time: 'now', ip: '127.0.0.1', location: 'Local', device: 'Test' }, 'Alice'), null);
  assert.equal(await EmailService.sendPasswordChangedEmail(SECRET_EMAIL, '2026-12-19', '12:00', 'Alice'), null);
  assert.equal(await EmailService.sendReportReadyEmail(SECRET_EMAIL, 'Weekly', '7d', '2026-12-19', 'Alice'), null);
  assert.equal(await EmailService.sendPlanDowngradedEmail(SECRET_EMAIL, 'Nano', '2026-12-19', 'Alice'), null);
  assert.equal(await EmailService.sendReceiptEmail(SECRET_EMAIL, Buffer.from('%PDF-'), SECRET_PAYMENT_ID, 'Alice'), null);
  assert.equal(await EmailService.sendWelcomeEmail(SECRET_EMAIL, 'Alice'), null);
  await assert.rejects(() =>
    EmailService.sendContactRequest({ name: 'Alice', email: SECRET_EMAIL, subject: 'Help', message: SECRET_BODY })
  );

  const combined = readLogs();
  assert.match(combined, /\[error\] \[Email\] Failed to send verification email/);
  assert.match(combined, /\[error\] \[Email\] Failed to send password reset email/);
  assert.match(combined, /\[error\] \[EmailService\] Contact request failed/);
  assertNoLeaks(combined);
});

test('EmailService sanitizes provider timeout and network errors across all console levels', async (t) => {
  const readLogs = captureConsole(t);
  t.mock.method(globalThis, 'fetch', async () => {
    const err = new Error(
      `Provider timeout for ${SECRET_EMAIL} otp=${SECRET_OTP} reset=${SECRET_LINK} meta=${SECRET_META}`
    );
    err.name = 'AbortError';
    throw err;
  });

  assert.equal(await EmailService.sendVerificationEmail(SECRET_EMAIL, SECRET_OTP, 'Alice'), null);
  assert.equal(await EmailService.sendPasswordResetEmail(SECRET_EMAIL, SECRET_LINK), null);
  assert.equal(await EmailService.sendPlanDowngradedEmail(SECRET_EMAIL, 'Nano', '2026-12-19', 'Alice'), null);
  await assert.rejects(() =>
    EmailService.sendContactRequest({ name: 'Alice', email: SECRET_EMAIL, subject: 'Help', message: SECRET_BODY })
  );

  const combined = readLogs();
  assert.match(combined, /\[error\] \[Email\]/);
  assertNoLeaks(combined);
});

test('auth.controller and payment.controller never pass raw EmailService rejections to console', () => {
  const authSrc = readFileSync(new URL('../src/controllers/auth.controller.js', import.meta.url), 'utf8');
  const paymentSrc = readFileSync(new URL('../src/controllers/payment.controller.js', import.meta.url), 'utf8');
  assert.doesNotMatch(authSrc, /\.catch\(\s*console\.(log|info|warn|error)\s*\)/);
  assert.doesNotMatch(paymentSrc, /\.catch\(\s*console\.(log|info|warn|error)\s*\)/);
});

test('sign-in alerts use approximate location and escape untrusted text', async t => {
  const { signInLocation } = await import('../src/services/geo.service.js');
  const before = { ...process.env };
  t.after(() => {
    for (const key of ['VERCEL', 'WP_RUNTIME']) {
      if (before[key] == null) delete process.env[key];
      else process.env[key] = before[key];
    }
  });
  const headers = { 'x-vercel-ip-city': 'S%C3%A3o%20Paulo', 'x-vercel-ip-country': 'BR' };
  const messages = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    messages.push(JSON.parse(options.body));
    return Response.json({ id: 'test-alert' });
  });
  process.env.VERCEL = '0';
  assert.match(await signInLocation('8.8.8.8', headers), /United States$/);
  assert.equal(await signInLocation('127.0.0.1', headers), 'Location unavailable');
  assert.equal(await signInLocation('invalid'), 'Location unavailable');
  process.env.VERCEL = '1';
  process.env.WP_RUNTIME = 'vercel-functions';
  const location = await signInLocation('203.0.113.1', headers);
  assert.equal(location, 'São Paulo, Brazil');
  assert.equal(await signInLocation('203.0.113.1', { ...headers, 'x-vercel-ip-city': '%zz' }), 'Brazil');
  assert.equal(await signInLocation('203.0.113.1', { ...headers, 'x-vercel-ip-city': '<img>' }), 'Brazil');
  await EmailService.sendNewLoginEmail(SECRET_EMAIL, {
    time: 'now', ip: '203.0.113.1', location, device: '<script>unsafe</script>'
  }, '<Alice>');
  assert.equal(messages.length, 1);
  assert.match(messages[0].html, /Approximate location:<\/strong> São Paulo, Brazil/);
  assert.match(messages[0].html, /&lt;Alice&gt;/);
  assert.doesNotMatch(messages[0].html, /<script>|Unknown Location/);
});
