// Only the email transport is replaced. Verification still uses the application code.
import { writeFile } from 'node:fs/promises';
import EmailService from './packages/server/src/services/email.service.js';

if (process.env.NODE_ENV !== 'test' || process.env.SUPABASE_URL !== 'http://gateway' ||
    process.env.BILLING_HOLD !== 'true') throw Error('Disposable acceptance stack required');
EmailService.sendNewLoginEmail = EmailService.sendWelcomeEmail = EmailService.sendPasswordChangedEmail = async () => true;
EmailService.sendPasswordResetEmail = async (email, link) => {
  if (!email.endsWith('@example.test')) throw Error('Fixture address required');
  await writeFile('/tmp/fixture-reset', link, { mode: 0o600 });
  return true;
};
EmailService.sendVerificationEmail = async (email, code) => {
  if (!email.endsWith('@example.test')) throw Error('Fixture address required');
  await writeFile('/tmp/fixture-mail', String(code), { mode: 0o600 });
  return true;
};

// Translate only the disposable REST rate-limit request to the same Lua on local Redis.
// Socket.IO uses the application's unmodified Redis adapter on each API instance.
if (process.env.WP_REDIS_REST_URL !== 'https://limits.example.test' ||
    process.env.WP_SOCKET_REDIS_URL !== 'redis://redis:6379') throw Error('Isolated Redis required');
const { default: Redis } = await import('ioredis');
const redis = new Redis(process.env.WP_SOCKET_REDIS_URL, { maxRetriesPerRequest: 1 });
const request = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (url !== process.env.WP_REDIS_REST_URL) return request(url, options);
  const [command, ...args] = JSON.parse(options.body);
  if (command !== 'EVAL' || options.headers.Authorization !== 'Bearer disposable-only') {
    throw Error('Unexpected rate limit request');
  }
  return Response.json({ result: await redis.eval(...args) });
};
