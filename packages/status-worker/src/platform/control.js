import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { Invalid } from './journal.js';
import { credential, origin, request } from './transport.js';

export function control({ store, observer, operators }) {
  const accounts = [
    ['observer', credential(observer)],
    ...Object.entries(operators).map(([name, key]) => {
      if (!/^[a-z][a-z0-9_-]{1,40}$/.test(name) || name === 'observer') throw Error('Invalid operator name');
      return [name, credential(key)];
    }),
  ];
  if (accounts.length < 2 || new Set(accounts.map(([, key]) => key)).size !== accounts.length)
    throw Error('Separate credentials required');
  return createServer({ maxHeaderSize: 8192, requestTimeout: 5000 }, async (req, res) => {
    const reply = (status, body = undefined) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body ?? { success: false, error: 'Request rejected' }));
    };
    const auth = Buffer.from(req.headers.authorization || '');
    const actor = accounts.find(([, key]) => {
      const expected = Buffer.from('Bearer ' + key);
      return auth.length === expected.length && timingSafeEqual(auth, expected);
    })?.[0];
    if (
      !actor ||
      req.headers.origin ||
      req.headers.cookie ||
      req.url !== (actor === 'observer' ? '/observations' : '/operator')
    )
      return reply(403);
    try {
      if (req.method === 'GET' && actor !== 'observer') return reply(200, { success: true, data: store.read() });
      if (
        req.method !== 'POST' ||
        req.headers['content-type'] !== 'application/json' ||
        req.headers['transfer-encoding'] ||
        !(Number(req.headers['content-length']) <= 4096)
      )
        return reply(400);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const command = JSON.parse(Buffer.concat(chunks).toString());
      const result = store.write(actor, command);
      reply(200, { success: true, data: result });
    } catch (error) {
      reply(error instanceof Invalid || error instanceof SyntaxError ? 400 : 503);
    }
  });
}

// Run from a separate failure domain. Operator edits cannot renew the timestamp.
export function heartbeat(site, deliver) {
  const url = origin(site) + '/api/v1/platform/status';
  let lost = false;
  return async (now = Date.now()) => {
    const response = await request(url).catch(() => null);
    const summary = response?.value?.data?.summary;
    const at = Date.parse(summary?.last_observation_at);
    const stale = !(response?.status === 200 && summary?.stale === false && at <= now + 5000 && now - at < 180000);
    if (stale !== lost) {
      await deliver({
        component: 'observer',
        status: stale ? 'stale' : 'restored',
        at: new Date(now).toISOString(),
      });
      lost = stale;
    }
  };
}
