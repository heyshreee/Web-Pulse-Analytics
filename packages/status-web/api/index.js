import { isIP } from 'node:net';
import { handler } from '../src/server.js';
import { publicChecks } from '../src/public-checks.js';
import { hostedReader } from '../src/platform.js';
import { dailyHistoryReader } from '../src/daily-history.js';

const {
  WP_SNAPSHOT_ORIGIN,
  WP_VERIFY_KEY_PEM,
  WP_DAILY_HISTORY_ENABLED,
  WP_DAILY_HISTORY_ORIGIN,
  WP_DAILY_HISTORY_KEY,
  WP_DAILY_HISTORY_ANON_KEY,
} = process.env;
const platform = WP_SNAPSHOT_ORIGIN || WP_VERIFY_KEY_PEM
  ? hostedReader(WP_SNAPSHOT_ORIGIN, WP_VERIFY_KEY_PEM)
  : publicChecks();
const dailyHistory = WP_DAILY_HISTORY_ENABLED === 'true'
  ? dailyHistoryReader({
      origin: WP_DAILY_HISTORY_ORIGIN,
      apiKey: WP_DAILY_HISTORY_KEY,
      anonKey: WP_DAILY_HISTORY_ANON_KEY,
      gateway: process.env.WP_DAILY_HISTORY_GATEWAY === 'true',
    })
  : undefined;
const sites = [];
for (const host of ['status.webpulseanalytics.tech', process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
  if (!host) continue;
  const serve = handler({
    site: 'https://' + host,
    platform,
    dailyHistory,
    api: process.env.WP_STATUS_ENABLED === 'true' && host === 'status.webpulseanalytics.tech'
      ? 'https://api.webpulseanalytics.tech' : undefined,
    // Use the provider's client address only inside its managed runtime.
    clientAddress(req) {
      const ip = req.headers['x-real-ip'];
      return process.env.VERCEL === '1' && typeof ip === 'string' && isIP(ip) ? ip : req.socket.remoteAddress;
    },
  });
  sites.push({ host, serve });
}

export default function status(req, res) {
  const site = sites.find(({ host }) => host === req.headers.host);
  if (!site) return res.writeHead(403).end();
  return site.serve(req, res);
}
