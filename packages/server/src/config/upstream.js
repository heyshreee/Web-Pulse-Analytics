import { Agent, fetch as pooledFetch } from 'undici';

// Separate pools keep bursts of PostgREST reads from queueing quota checks.
// Use short idle lifetimes on suspended function instances and always verify TLS.
export function transport(connections) {
  return new Agent({
    connections,
    pipelining: 1,
    keepAliveTimeout: 15000,
    keepAliveMaxTimeout: 20000,
    connect: { timeout: 5000, autoSelectFamily: true, autoSelectFamilyAttemptTimeout: 100 },
  });
}

const database = transport(16);
const limits = transport(12);
const transient = new Set(['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET']);

// PostgREST backs off for a second following transport failure. A reused
// connection can close between checkout and dispatch. Recover once for safe
// reads only. HTTP responses (including throttling) stay under SDK control.
export async function databaseFetch(url, options = {}, send = pooledFetch) {
  const request = { ...options, dispatcher: database, redirect: 'error' };
  try {
    return await send(url, request);
  } catch (error) {
    if (!['GET', 'HEAD'].includes(options.method) || options.signal?.aborted ||
        !transient.has(error.cause?.code) || new Headers(options.headers).has('x-retry-count')) {
      throw error;
    }
    return send(url, request);
  }
}

// EVAL is a write, even on read-only dashboard routes. Never retry it.
export function quotaFetch(url, options) {
  return pooledFetch(url, { ...options, dispatcher: limits, redirect: 'error' });
}
