import jwt from 'jsonwebtoken';
import { parseDeploymentConfig } from '../src/config/deployment.js';

// Only used by the bundled private PostgREST stack. Never reuse the session
// signing key for a token that grants database access.
const { REST_JWT_SECRET: key, JWT_SECRET: session } = process.env;
if (parseDeploymentConfig().cloudMode || process.env.SUPABASE_URL !== 'http://gateway' ||
    !/^[0-9a-f]{64}$/i.test(key || '') || !/^[0-9a-f]{64}$/i.test(session || '') || key === session) {
  throw new Error('Community stack requires separate 32-byte hex REST_JWT_SECRET and JWT_SECRET');
}
process.env.SUPABASE_SERVICE_KEY = jwt.sign({ role: 'service_role' }, key, { algorithm: 'HS256' });
delete process.env.REST_JWT_SECRET;
await import('../src/server.js');
