import { createHash } from 'node:crypto';
import { quotaFetch } from '../config/upstream.js';
import AppError from '../errors/AppError.js';

// Counters and expiry must be written together, even if the worker exits.
const increment = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {hits, redis.call('PTTL', KEYS[1])}`;

export function windowStore(scope, config = process.env, request = config.WP_RUNTIME === 'vercel-functions' ? quotaFetch : fetch) {
  if (config.WP_RUNTIME !== 'vercel-functions') return undefined;
  const prefix = 'wp:' + config.VERCEL_ENV + ':' + scope + ':';
  let windowMs;
  async function execute(key, command) {
    const name = prefix + createHash('sha256').update(key).digest('hex');
    try {
      if (!config.WP_REDIS_REST_TOKEN || new URL(config.WP_REDIS_REST_URL).protocol !== 'https:') throw Error();
      const response = await request(config.WP_REDIS_REST_URL, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1500),
        headers: { Authorization: 'Bearer ' + config.WP_REDIS_REST_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify(command(name))
      });
      if (!response.ok) throw Error();
      const { result, error } = await response.json();
      if (error || result == null) throw Error();
      return result;
    } catch {
      throw new AppError(503, 'Rate limit store unavailable', 'LIMIT_STORE_UNAVAILABLE');
    }
  }
  return {
    prefix,
    init(options) { windowMs = options.windowMs; },
    async increment(key) {
      const result = await execute(key, name => ['EVAL', increment, 1, name, windowMs]);
      if (!Array.isArray(result) || result.length !== 2 ||
          !result.every(Number.isSafeInteger) || result[0] < 1 || result[1] < 0 || result[1] > windowMs) {
        throw new AppError(503, 'Invalid counter', 'LIMIT_STORE_UNAVAILABLE');
      }
      return { totalHits: result[0], resetTime: new Date(Date.now() + result[1]) };
    },
    decrement(key) {
      return execute(key, name => ['EVAL', "if redis.call('EXISTS', KEYS[1]) == 1 then return redis.call('DECR', KEYS[1]) end return 0", 1, name]);
    },
    resetKey(key) { return execute(key, name => ['DEL', name]); }
  };
}
