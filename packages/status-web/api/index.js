import { isIP } from 'node:net';
import { handler } from '../src/server.js';
import { publicChecks } from '../src/public-checks.js';

const platform = publicChecks();
const sites = new Map();
for (const host of ['status.webpulseanalytics.tech', process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
  if (!host) continue;
  sites.set(host, handler({
    site: 'https://' + host,
    platform,
    api: process.env.WP_STATUS_ENABLED === 'true' && host === 'status.webpulseanalytics.tech'
      ? 'https://api.webpulseanalytics.tech' : undefined,
    // Use the provider's client address only inside its managed runtime.
    clientAddress(req) {
      const ip = req.headers['x-real-ip'];
      return process.env.VERCEL === '1' && typeof ip === 'string' && isIP(ip) ? ip : req.socket.remoteAddress;
    },
  }));
}

export default function status(req, res) {
  const serve = sites.get(req.headers.host);
  if (!serve) return res.writeHead(403).end();
  return serve(req, res);
}
