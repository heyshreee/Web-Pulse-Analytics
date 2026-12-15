import { createHash, randomUUID } from 'node:crypto';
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

export function sharedLimit(key, rate, burst = 0, config = process.env, request = fetch) {
    const url = config.WP_REDIS_REST_URL;
    const token = config.WP_REDIS_REST_TOKEN;
    if (!url && !token) return null;
    return consume();

    async function consume() {
        try {
            if (!token || new URL(url).protocol !== 'https:') throw Error();
            const hash = createHash('sha256').update(key).digest('hex');
            const name = 'wp:' + (burst ? 'events:' : 'api:') + hash;
            const response = await request(url, {
                method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1500),
                headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                body: JSON.stringify(['EVAL', limitScript, 1, name, rate, burst, randomUUID()])
            });
            if (!response.ok) throw Error();
            const { result } = await response.json();
            if (!Array.isArray(result) || result.length !== 3 ||
                !result.every(n => Number.isSafeInteger(n) && n >= 0) || result[0] > 1) throw Error();
            return { allowed: result[0] === 1, remaining: result[1], retryAfterSec: result[2], limit: rate, burst };
        } catch {
            throw new AppError(503, 'Rate limit store unavailable', 'LIMIT_STORE_UNAVAILABLE');
        }
    }
}
