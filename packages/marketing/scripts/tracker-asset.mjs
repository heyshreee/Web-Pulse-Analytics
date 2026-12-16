import { buildTrackerBundle, DEFAULT_API_BASE_URL } from '@webpulse/tracker';

export async function compileTracker(apiUrl) {
  const url = new URL(apiUrl || DEFAULT_API_BASE_URL);
  if (!['http:', 'https:'].includes(url.protocol) || !['/', '/api', '/api/v1', '/api/', '/api/v1/'].includes(url.pathname) ||
      url.username || url.password || url.hash || url.search) {
    throw Error('Invalid tracker API base');
  }
  const { minifiedCode } = await buildTrackerBundle({
    apiBaseUrl: url.origin + '/api/v1',
    allowedOrigins: [url.origin],
  });
  return minifiedCode;
}

export function trackerAsset() {
  let config;
  let source;
  const serve = (server) => {
    server.middlewares.use(async (req, res, next) => {
      if (req.url?.split('?')[0] !== '/tracker.js') return next();
      try {
        source ??= compileTracker(config.env.VITE_API_URL || 'http://localhost:3000');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'no-store');
        res.end(await source);
      } catch (err) {
        next(err);
      }
    });
  };
  return {
    name: 'webpulse-tracker',
    configResolved(value) { config = value; },
    configureServer: serve,
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'tracker.js', source: await compileTracker(config.env.VITE_API_URL) });
    },
  };
}
