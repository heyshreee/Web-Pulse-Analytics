import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { render } from './render.js';
import { platformReader } from './platform.js';

const assets = {
  '/style.css': 'text/css',
  '/browser.js': 'text/javascript',
  '/consent.js': 'text/javascript',
  '/network.svg': 'image/svg+xml',
  '/horizon.webp': 'image/webp',
  '/doto.woff2': 'font/woff2',
  '/mark.png': 'image/png',
};
const files = new Map(
  Object.entries(assets).map(([path, type]) => [
    path,
    {
      type,
      body: readFileSync(new URL('.' + path, import.meta.url)),
    },
  ]),
);
function origin(raw) {
  const url = new URL(raw);
  if (
    url.origin !== raw ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))
  )
    throw Error('Invalid status origin');
  return url;
}
const pathPattern =
  /^\/p\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\?(components|incidents|maintenance)=([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}))?$/;
async function boundedJson(response) {
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error();
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 4 * 1024 * 1024) throw Error();
    chunks.push(chunk);
  }
  const result = JSON.parse(Buffer.concat(chunks).toString());
  if (result?.success !== true || !result.data) throw Error();
  return result.data;
}

// Every document, including a conditional read, requires a fresh authorized snapshot.
// The browser has no API credentials or cross-origin dependency.
export function gateway(options) {
  return createServer({ maxHeaderSize: 8192, requestTimeout: 10000 }, handler(options));
}

export function handler({ api = undefined, site, platform = undefined, dailyHistory = undefined, custom = false, limit = 90,
  clientAddress = (req) => req.socket.remoteAddress }) {
  const upstream = api || !platform ? origin(api) : null,
    local = origin(site);
  if (custom && (local.protocol !== 'https:' || platform || !upstream || local.port))
    throw Error('Dedicated HTTPS origin required');
  const clients = new Map();
  let reset = 0;
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" +
        (platform && req.url === '/' ? "; font-src 'self'" : ''),
    );
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const fail = (code = 404) => {
      res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(code === 404 ? 'Page unavailable' : 'Status unavailable');
    };
    if (req.headers.host !== local.host || (req.headers.origin && req.headers.origin !== local.origin))
      return fail(403);
    const consent =
      !custom &&
      upstream &&
      /^\/consent\/([a-z0-9][a-z0-9-]{0,62})(?:\/(subscribe|verify|unsubscribe))?$/.exec(req.url);
    const post = req.method === 'POST' && consent?.[2];
    if (!post && !['GET', 'HEAD'].includes(req.method)) return fail(405);
    if (
      req.headers['transfer-encoding'] ||
      (post
        ? !(Number(req.headers['content-length']) <= 1024)
        : Number(req.headers['content-length'] ?? 0) !== 0) ||
      req.url.length > 256
    )
      return fail(400);
    const ip = clientAddress(req);
    if (Date.now() >= reset) {
      clients.clear();
      reset = Date.now() + 60000;
    }
    if (!clients.has(ip) && clients.size >= 10000) return fail(429);
    clients.set(ip, (clients.get(ip) ?? 0) + 1);
    if (clients.get(ip) > limit) {
      res.setHeader('Retry-After', '60');
      return fail(429);
    }
    if (consent) {
      const [, slug, action] = consent;
      if (!action) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(
          '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Email preferences · WebPulse Status</title><link rel="stylesheet" href="/style.css"><script defer src="/consent.js"></script></head><body><main><section><h1>Email preferences</h1><p id="page-name"></p><form id="subscription"><button hidden>Continue</button><p role="status"></p></form></section></main></body></html>',
        );
      }
      if (!post) return fail(405);
      if (req.headers.origin !== local.origin || req.headers['content-type'] !== 'application/json')
        return fail(403);
      try {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const url = new URL(upstream.origin);
        url.pathname = '/api/v1/public/status/' + encodeURIComponent(slug) + '/' + encodeURIComponent(action);
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'X-Forwarded-For': ip,
          },
          body: Buffer.concat(chunks),
          redirect: 'manual',
          credentials: 'omit',
          signal: AbortSignal.timeout(5500),
        });
        await response.body?.cancel();
        if (response.status !== 202)
          return fail([400, 404, 429].includes(response.status) ? response.status : 503);
        res.writeHead(202);
        return res.end();
      } catch {
        return fail(503);
      }
    }
    const asset = files.get(req.url);
    if (asset) {
      res.writeHead(200, { 'Content-Type': asset.type });
      return res.end(asset.body);
    }
    const document = (data, path, daily = null) => {
      const html = render(data, local.origin + path, Boolean(platform && path === '/'), daily);
      const tag = '"' + createHash('sha256').update(html).digest('hex') + '"';
      res.setHeader('ETag', tag);
      res.setHeader('Cache-Control', 'private, no-cache, must-revalidate');
      if (req.headers['if-none-match'] === tag) {
        res.writeHead(304);
        return res.end();
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html.replace('<html lang="en">', '<html lang="en" data-revision=' + tag + '>'));
    };
    if (platform && (req.url === '/' || req.url === '/api/v1/platform/status')) {
      try {
        const data = await platform();
        const daily = dailyHistory ? await dailyHistory().catch(() => ({ available: false, stale: false, services: [] })) : null;
        if (req.url === '/') return document(data, '/', daily);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ success: true, data: daily ? { ...data, daily } : data }));
      } catch {
        return fail(503);
      }
    }
    const match = pathPattern.exec(
      custom ? (req.url === '/' || req.url.startsWith('/?') ? '/p/custom' + req.url.slice(1) : '') : req.url,
    );
    if (!upstream || !match || ['platform', 'webpulse'].includes(match[1])) return fail();
    const [, slug, section, cursor] = match;
    const url = new URL(upstream.origin);
    const page = custom ? 'domains/' + local.hostname : encodeURIComponent(slug);
    url.pathname = '/api/v1/public/status/' + page + '/site';
    if (cursor) url.searchParams.set(section, cursor);
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-Forwarded-For': ip },
        redirect: 'manual',
        signal: AbortSignal.timeout(5500),
        credentials: 'omit',
      });
      if (!response.ok) {
        await response.body?.cancel();
        return fail([400, 404, 429].includes(response.status) ? response.status : 503);
      }
      const data = await boundedJson(response);
      if (custom) return document(data, '/');
      if (data.summary?.slug !== slug) return fail(503);
      return document(data, '/p/' + slug);
    } catch {
      fail(503);
    }
  };
}
if (import.meta.main) {
  const port = Number(process.env.PORT || 5180);
  const platform = process.env.WP_SNAPSHOT_FILE
    ? platformReader(process.env.WP_SNAPSHOT_FILE, readFileSync(process.env.WP_VERIFY_KEY_FILE))
    : undefined;
  gateway({
    api: process.env.WP_STATUS_API_ORIGIN,
    site: process.env.WP_STATUS_SITE_ORIGIN,
    platform,
    custom: process.env.WP_STATUS_CUSTOM_HOST === 'true',
  }).listen(port, process.env.HOST || '127.0.0.1');
}
