import { timingSafeEqual } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import { isValidTrackingId } from '@webpulse/tracker';
import { env } from '../config/env.js';
import { classifyHit } from '../utils/classifyHit.js';
import { fail, success } from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';

async function readable(client, table, signal) {
  if (!client) return 'unknown';
  try {
    const { status, error } = await client
      .from(table)
      .select('id', { head: true })
      .limit(1)
      .abortSignal(signal)
      .retry(false);
    if (status === 200 && !error) return 'ok';
    return status >= 500 || !status ? 'failed' : 'unknown';
  } catch {
    return 'failed';
  }
}

export function mountDiagnostics(app, webhook) {
  const token = process.env.WP_PLATFORM_DIAGNOSTIC_TOKEN;
  if (
    !env.cloudMode ||
    process.env.WP_PLATFORM_DIAGNOSTICS !== 'true' ||
    !/^[a-zA-Z0-9_-]{32,128}$/.test(token || '')
  )
    return;
  const expected = Buffer.from('Bearer ' + token);
  // Use a dedicated read-only role. Never fall back to the application service key.
  const key = process.env.WP_PLATFORM_READ_KEY;
  const client =
    key &&
    key !== env.supabaseServiceKey &&
    createClient(env.supabaseUrl, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (url, init) => fetch(url, { ...init, redirect: 'error' }) },
    });
  const guard = [
    (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    },
    rateLimit({ windowMs: 60000, limit: 60, handler: (_req, res) => fail(res, 429, 'Too many requests') }),
    (req, res, next) => {
      const supplied = Buffer.from(req.headers.authorization || '');
      if (
        req.headers.cookie ||
        req.headers.origin ||
        req.url.includes('?') ||
        supplied.length !== expected.length ||
        !timingSafeEqual(expected, supplied)
      ) {
        return fail(res, 403, 'Forbidden');
      }
      next();
    },
  ];
  app.get('/health/live', ...guard, (_req, res) => success(res, { live: true }));
  app.get(
    '/health/ready',
    ...guard,
    asyncHandler(async (_req, res) => {
      const signal = AbortSignal.timeout(1500);
      const timeout = new Promise((resolve) =>
        signal.addEventListener('abort', () => resolve('failed'), { once: true }),
      );
      const [database, authentication] = await Promise.all(
        ['projects', 'user_sessions'].map((table) => Promise.race([readable(client, table, signal), timeout])),
      );
      const configured = env.deployment.billingEnabled
        ? env.razorpayKeyId && env.razorpayKeySecret && env.razorpayWebhookSecret
        : process.env.BILLING_HOLD === 'true';
      const sample = classifyHit('event', ' synthetic_probe ');
      const checks = {
        database,
        authentication,
        billing: configured && typeof webhook === 'function' ? 'ok' : 'failed',
        ingestion:
          isValidTrackingId('trk_status_probe') &&
          sample.resolvedEventName === 'synthetic_probe' &&
          sample.resolvedType === 'event'
            ? 'ok'
            : 'failed',
      };
      return Object.values(checks).every((value) => value === 'ok')
        ? success(res, checks)
        : fail(res, 503, 'Dependencies unavailable', 'NOT_READY', checks);
    }),
  );
}
