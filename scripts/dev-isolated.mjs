import { once } from 'node:events';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';
import { startLocalDatabase } from './acceptance/local-database.mjs';

// Like browser acceptance, ignore hosted DB credentials and payment settings.
// Only the public OAuth client ID is used for verifying Google ID/access tokens.
const file = fileURLToPath(new URL('../packages/server/.env', import.meta.url));
const clientId = existsSync(file) ? parse(readFileSync(file)).GOOGLE_CLIENT_ID : '';
const cloud = process.env.EDITION?.toLowerCase() === 'cloud';
const db = await startLocalDatabase();
try {
  Object.assign(process.env, {
    PORT: '3000',
    WP_LOOPBACK_ONLY: 'true',
    CLOUD_MODE: String(cloud),
    BILLING_ENABLED: 'false',
    BILLING_HOLD: 'true',
    WP_CLEANUP_MODE: 'external',
    SUPABASE_URL: 'http://127.0.0.1:' + db.proxyPort,
    SUPABASE_SERVICE_KEY: db.serviceRoleJwt,
    JWT_SECRET: db.appJwtSecret,
    FRONTEND_URL: 'http://localhost:5173',
    FRONTEND_URLS: 'http://localhost:5173,http://localhost:5174,http://localhost:5175',
    V1_FRONTEND_URL: 'http://localhost:5173',
    V2_FRONTEND_URL: 'http://localhost:5175',
    MARKETING_FRONTEND_URL: 'http://localhost:5174',
    BACKEND_URL: 'http://localhost:3000',
    GOOGLE_CLIENT_ID: clientId || '',
  });
  const { default: server } = await import('../packages/server/src/server.js');
  console.log('Disposable local database. Stop with Ctrl+C to discard all data.');
  await once(server, 'close');
} finally {
  await db.close();
}
