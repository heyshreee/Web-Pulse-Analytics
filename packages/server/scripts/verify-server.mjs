import assert from 'node:assert/strict';

// Run purely offline with test defaults so build/typecheck never loads .env or contacts Supabase.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET ||= 'verify-only-jwt-secret';
process.env.SUPABASE_URL ||= 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_KEY ||= 'verify-only-service-key';

const [
  { default: createApp },
  { default: setupVisitorSocket },
  constantsPkg,
  trackerPkg,
  typesPkg,
  utilitiesPkg,
] = await Promise.all([
  import('../src/app.js'),
  import('../src/socket/visitorSocket.js'),
  import('@webpulse/constants'),
  import('@webpulse/tracker'),
  import('@webpulse/types'),
  import('@webpulse/utilities'),
]);

const app = createApp();
assert.equal(typeof app, 'function', 'createApp() must return an Express application');
assert.equal(typeof setupVisitorSocket, 'function', 'setupVisitorSocket must be a function');
assert.equal(typeof trackerPkg.renderTrackerScript, 'function', '@webpulse/tracker renderTrackerScript must resolve');
assert.equal(typeof constantsPkg.normalizePlanId, 'function', '@webpulse/constants normalizePlanId must resolve');
assert.equal(typeof utilitiesPkg.isSafeApiKey, 'function', '@webpulse/utilities isSafeApiKey must resolve');
assert.ok(Array.isArray(typesPkg.SUPABASE_TABLE_NAMES), '@webpulse/types SUPABASE_TABLE_NAMES must resolve');

function collectPaths(router, prefix = '') {
  const paths = [];
  const stack = router?.stack || [];
  for (const layer of stack) {
    if (layer.route?.path) {
      const routePaths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      for (const routePath of routePaths) {
        paths.push(`${prefix}${routePath}`);
      }
    } else if (layer.handle?.stack) {
      let mount = '';
      if (!layer.slash) {
        if (typeof layer.rawPath === 'string') {
          mount = layer.rawPath;
        } else if (typeof layer.path === 'string') {
          mount = layer.path;
        }
      }
      paths.push(...collectPaths(layer.handle, `${prefix}${mount}`));
    }
  }
  return paths;
}

const rootRouter = app.router || app._router;
const registeredRoutes = collectPaths(rootRouter);

const requiredEndpoints = [
  '/',
  '/health',
  '/api/v1/health',
  '/api/v1/track/script.js',
  '/api/v1/track/tracker.js',
  '/api/v1/track/:trackingId/script.js',
  '/api/v1/track/events',
  '/api/v1/track/:trackingId',
  '/api/track/script.js',
  '/api/track/events',
  '/api/track/:trackingId',
  '/api/v1/analytics/count',
  '/api/v1/projects/:id/pin',
  '/api/v1/auth/login',
  '/api/v1/payment/order',
];

for (const endpoint of requiredEndpoints) {
  assert.ok(
    registeredRoutes.includes(endpoint),
    `Expected route ${endpoint} to be registered on Express app`
  );
}

console.log(
  `Verified @webpulse/server app initialization and ${registeredRoutes.length} route entries (no port bound, no Supabase calls).`
);
