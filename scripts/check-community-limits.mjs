// Run from the repository root with node --input-type=module < scripts/check-community-limits.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { closeLocalLimits, sharedLimit } from './packages/server/src/services/sharedLimits.js';

assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.CLOUD_MODE, 'false');
const redis = new URL(process.env.WP_LOCAL_REDIS_URL);
assert.ok(['redis', '127.0.0.1', 'localhost'].includes(redis.hostname));
assert.equal(redis.protocol, 'redis:');
const key = randomUUID();
try {
  const results = await Promise.all(Array.from({ length: 20 }, () => sharedLimit(key, 3)));
  assert.equal(results.filter(result => result.allowed).length, 3);
  assert.equal((await sharedLimit(key, 2, 3)).remaining, 2);
  console.log('Community API and ingestion limits passed');
} finally {
  closeLocalLimits();
}
