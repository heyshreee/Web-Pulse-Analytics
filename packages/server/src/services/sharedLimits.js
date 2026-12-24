import { createHash, randomUUID } from 'node:crypto';
import { quotaFetch } from '../config/upstream.js';
import AppError from '../errors/AppError.js';

// Redis TIME keeps all API instances on a single clock. Each check and
// mutation executes atomically, with no per-key state left after inactivity.
export const limitScript = `
local clock = redis.call('TIME')
local now = clock[1]*1000 + math.floor(clock[2]/1000)
local key = KEYS[1]
local rate = tonumber(ARGV[1])
local burst = tonumber(ARGV[2])
if burst == 0 then
  redis.call('ZREMRANGEBYSCORE',key,'-inf',now-60000)
  local used = redis.call('ZCARD',key)
  if used >= rate then
    local oldest = redis.call('ZRANGE',key,0,0,'WITHSCORES')
    return {0,0,math.max(1,math.ceil((oldest[2]+60000-now)/1000))}
  end
  redis.call('ZADD',key,now,ARGV[3])
  redis.call('PEXPIRE',key,60000)
  return {1,rate-used-1,0}
end
local state = redis.call('HMGET',key,'tokens','at')
local elapsed = math.max(0,now-(tonumber(state[2]) or now))
local tokens = math.min(burst,(tonumber(state[1]) or burst)+elapsed*rate/1000)
local allowed = tokens >= 1 and 1 or 0
tokens = tokens-allowed
redis.call('HSET',key,'tokens',tokens,'at',now)
redis.call('PEXPIRE',key,math.ceil(burst*1000/rate))
return {allowed,math.floor(tokens),1-allowed}
`;

let localClient;
async function localEval(url, args) {
    if (!localClient) {
        const { default: Redis } = await import('ioredis');
        // Concurrent callers can all be waiting on the same module import.
        if (localClient) return localClient.eval(...args);
        localClient = new Redis(url, {
            connectTimeout: 1500, commandTimeout: 1500, maxRetriesPerRequest: 1,
            retryStrategy: attempt => Math.min(100 * attempt, 2000),
        });
        // Surface connection failures through the same sanitized 503 as the REST store.
        localClient.on('error', () => {});
    }
    return localClient.eval(...args);
}

export function closeLocalLimits() {
    localClient?.disconnect();
    localClient = undefined;
}

export function sharedLimit(key, rate, burst = 0, config = process.env, request = config.WP_RUNTIME === 'vercel-functions' ? quotaFetch : fetch) {
    const url = config.WP_REDIS_REST_URL;
    const token = config.WP_REDIS_REST_TOKEN;
    const local = config.WP_LOCAL_REDIS_URL;
    if (!url && !token && !local) return null;
    return consume();

    async function consume() {
        try {
            const hash = createHash('sha256').update(key).digest('hex');
            const name = 'wp:' + (burst ? 'events:' : 'api:') + hash;
            const args = [limitScript, 1, name, rate, burst, randomUUID()];
            let result;
            if (local) {
                if (url || token || config.WP_RUNTIME === 'vercel-functions' || config.CLOUD_MODE?.trim().toLowerCase() === 'true') throw Error();
                result = await localEval(local, args);
            } else {
                if (!token || new URL(url).protocol !== 'https:') throw Error();
                const response = await request(url, {
                    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1500),
                    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                    body: JSON.stringify(['EVAL', ...args])
                });
                if (!response.ok) throw Error();
                result = (await response.json()).result;
            }
            if (!Array.isArray(result) || result.length !== 3 ||
                !result.every(n => Number.isSafeInteger(n) && n >= 0) || result[0] > 1) throw Error();
            return { allowed: result[0] === 1, remaining: result[1], retryAfterSec: result[2], limit: rate, burst };
        } catch {
            throw new AppError(503, 'Rate limit store unavailable', 'LIMIT_STORE_UNAVAILABLE');
        }
    }
}
