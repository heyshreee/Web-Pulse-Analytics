import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { provider, sendMail } from '../src/delivery/main.js';

test('mail adapter retains identity across throttling and never assumes ambiguous acceptance', async (t) => {
  const job = {
    id: randomUUID(),
    kind: 'opened',
    page: 'Site',
    body: { title: 'Issue' },
    slug: 'site',
    consentSlug: 'site',
  };
  const recipient = { address: 'test@example.test', unsubscribe: 'fake' };
  const token = 'a'.repeat(48);
  let n = 0;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const data = JSON.parse(Buffer.concat(chunks).toString());
    assert.equal(req.headers['idempotency-key'], job.id);
    assert.equal(req.headers.authorization, 'Bearer ' + token);
    assert.equal(req.url, '/emails');
    assert.deepEqual(data.to, [recipient.address]);
    assert.equal(data.from, 'notify@example.test');
    assert.match(data.text, /unsubscribe=fake/);
    const [code, body] = [
      [429, {}],
      [200, { id: 'receipt' }],
      [200, {}],
      [503, {}],
      [422, {}],
    ][n++];
    res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const site = 'http://127.0.0.1:' + server.address().port;
  const options = {
    WP_MAIL_PROVIDER: 'resend',
    WP_MAIL_TOKEN: token,
    WP_MAIL_FROM: 'notify@example.test',
    WP_MAIL_ORIGIN: site,
  };
  assert.throws(() => provider({ ...options, WP_MAIL_ORIGIN: 'https://untrusted.test' }));
  assert.throws(() => provider({ ...options, WP_MAIL_FROM: 'notify@example.test\nCc:other@example.test' }));
  for (const expected of ['temporary', 'accepted', 'uncertain', 'uncertain', 'rejected']) {
    assert.equal(await sendMail(job, recipient, { site, ...provider(options) }), expected);
  }
});
