import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  ALLOWED_FROM,
  ALLOWED_TO,
  isAllowedMailOrigin,
  sendOperatorAlert,
} from '../../supabase/functions/platform-daily-monitor/email.ts';

function makeJob(overrides = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    lease: '22222222-2222-4222-8222-222222222222',
    service_id: 'api',
    service_name: 'API health endpoint',
    check_date: '2027-01-01',
    transition: 'failure',
    observed_at: '2026-12-31T18:30:05.000Z',
    reason_code: 'timeout',
    recipient: ALLOWED_TO,
    ...overrides,
  };
}

test('queued Beta failures and recoveries never reach the mail provider', async () => {
  for (const transition of ['failure', 'recovery']) {
    let sent = false;
    const result = await sendOperatorAlert(makeJob({ service_id: 'v2', transition }), {
      resendApiKey: 'fixture',
      fetcher: async () => { sent = true; return Response.json({ id: 'unexpected' }); },
    });
    assert.equal(sent, false);
    assert.equal(result.outcome, 'rejected');
  }
});

test('origin and recipient allowlists block unauthorized targets without calling network', async () => {
  assert.equal(isAllowedMailOrigin('https://api.resend.com'), true);
  assert.equal(isAllowedMailOrigin('http://127.0.0.1:4567'), true);
  assert.equal(isAllowedMailOrigin('http://127.0.0.1:4567', false), false);
  assert.equal(isAllowedMailOrigin('https://evil.example'), false);

  let called = false;
  const badRecipient = await sendOperatorAlert(makeJob({ recipient: 'customer@example.test' }), {
    resendApiKey: 'test-key',
    resendOrigin: 'http://127.0.0.1:9999',
    fetcher: async () => {
      called = true;
      return Response.json({ id: 'x' });
    },
  });
  assert.deepEqual(badRecipient, { outcome: 'rejected', providerMessageId: null });
  assert.equal(called, false);

  const badOrigin = await sendOperatorAlert(makeJob(), {
    resendApiKey: 'test-key',
    resendOrigin: 'https://evil.example',
    fetcher: async () => {
      called = true;
      return Response.json({ id: 'x' });
    },
  });
  assert.deepEqual(badOrigin, { outcome: 'rejected', providerMessageId: null });
  assert.equal(called, false);
});

test('local loopback email sink verifies Idempotency-Key, receipt, retries and uncertain sends', async (t) => {
  let mode = 'ok';
  const received = [];
  const sink = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    received.push({ url: req.url, headers: req.headers, body });
    if (mode === 'ok') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id: 'resend_msg_123' }));
    }
    if (mode === 'missing_id') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({}));
    }
    if (mode === 'rate_limit') {
      res.writeHead(429);
      return res.end('slow down');
    }
    if (mode === 'rejected') {
      res.writeHead(422);
      return res.end('bad');
    }
    res.writeHead(503);
    return res.end('down');
  });
  sink.listen(0, '127.0.0.1');
  await once(sink, 'listening');
  t.after(() => sink.close());
  const origin = `http://127.0.0.1:${sink.address().port}`;

  // Accepted
  const ok = await sendOperatorAlert(makeJob(), { resendApiKey: 're_test_key', resendOrigin: origin });
  assert.deepEqual(ok, { outcome: 'accepted', providerMessageId: 'resend_msg_123' });
  assert.equal(received[0].url, '/emails');
  assert.equal(received[0].headers['idempotency-key'], '11111111-1111-4111-8111-111111111111');
  assert.equal(received[0].body.from, ALLOWED_FROM);
  assert.deepEqual(received[0].body.to, [ALLOWED_TO]);
  assert.match(received[0].body.text, /once-daily scheduled check at 00:00 IST/);
  assert.match(received[0].body.text, /no claim about exact outage start time or total outage duration/);

  // 200 without id -> uncertain (routes to review)
  mode = 'missing_id';
  assert.deepEqual(
    await sendOperatorAlert(makeJob(), { resendApiKey: 're_test_key', resendOrigin: origin }),
    { outcome: 'uncertain', providerMessageId: null },
  );

  // 429 -> temporary retry
  mode = 'rate_limit';
  assert.deepEqual(
    await sendOperatorAlert(makeJob(), { resendApiKey: 're_test_key', resendOrigin: origin }),
    { outcome: 'temporary', providerMessageId: null },
  );

  // 422 -> rejected
  mode = 'rejected';
  assert.deepEqual(
    await sendOperatorAlert(makeJob(), { resendApiKey: 're_test_key', resendOrigin: origin }),
    { outcome: 'rejected', providerMessageId: null },
  );

  // 503 -> uncertain
  mode = 'server_error';
  assert.deepEqual(
    await sendOperatorAlert(makeJob(), { resendApiKey: 're_test_key', resendOrigin: origin }),
    { outcome: 'uncertain', providerMessageId: null },
  );
});
