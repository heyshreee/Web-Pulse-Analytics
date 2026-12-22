import { createHmac, timingSafeEqual } from 'node:crypto';
import { probe } from '../probe.js';

function mac(secret, id, timestamp, body) {
  return createHmac('sha256', Buffer.from(secret, 'hex'))
    .update(timestamp + '.' + id + '.')
    .update(body)
    .digest();
}
export function signed(job, secret, now = Date.now()) {
  const body = Buffer.from(
    JSON.stringify({ id: job.id, kind: job.kind, page: job.page, slug: job.slug, data: job.body }),
  );
  const timestamp = String(Math.floor(now / 1000));
  return {
    body,
    headers: {
      'content-type': 'application/json',
      'content-length': body.length,
      'x-status-id': job.id,
      'x-status-time': timestamp,
      'x-status-signature': mac(secret, job.id, timestamp, body).toString('hex'),
    },
  };
}
// Receiver example. Reserve IDs atomically in durable storage before accepting any side effect.
export async function verifyWebhook({ body, headers }, secret, reserve, now = Date.now()) {
  const id = headers['x-status-id'],
    timestamp = headers['x-status-time'],
    signature = headers['x-status-signature'];
  if (
    !Buffer.isBuffer(body) ||
    body.length > 32768 ||
    !/^\d{10}$/.test(timestamp) ||
    !/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.test(id) ||
    !/^[0-9a-f]{64}$/.test(signature) ||
    !/^[0-9a-f]{64}$/.test(secret) ||
    Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300 ||
    !timingSafeEqual(mac(secret, id, timestamp, body), Buffer.from(signature, 'hex'))
  )
    return false;
  const data = JSON.parse(body.toString());
  return data.id === id && (await reserve(id, data));
}

export async function sendWebhook(job, recipient, network) {
  const { address, secret } = recipient;
  const { resolver, dial, ca } = network;
  const result = await probe(
    { url: address, challenge: job.generation, timeout: 5000, expected: 204 },
    new AbortController().signal,
    network.authorize,
    resolver,
    dial,
    signed(job, secret),
    ca,
  );
  const code = 'code' in result ? result.code : 0;
  if (code >= 200 && code < 300) return 'accepted';
  if (code === 429 || result.outcome === 'dns') return 'temporary';
  if (['blocked', 'unverified', 'tls'].includes(result.outcome) || (code >= 300 && code < 500)) return 'rejected';
  return 'uncertain';
}
