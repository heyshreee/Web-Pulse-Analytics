#!/usr/bin/env node
'use strict';

/**
 * Verifies that @webpulse/server is reachable and healthy:
 *   1. GET /health -> HTTP 200 JSON with { status: 'ok' }
 *   2. GET /api/v1/track/script.js -> HTTP 200 JavaScript containing tracker SDK
 *
 * Usage:
 *   node scripts/health-check.js [--url=http://localhost:3000] [--timeout=5000] [--legacy]
 *   Use --legacy only for the pre-migration API which has no JSON health route.
 */

function parseArgs(argv) {
  let baseUrl = process.env.BACKEND_URL || 'http://localhost:3000';
  let timeoutMs = 5000;
  let legacy = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/health-check.js [--url=http://localhost:3000] [--timeout=5000] [--legacy]');
      process.exit(0);
    }
    if (arg === '--legacy') {
      legacy = true;
      continue;
    }
    if (arg.startsWith('--url=')) {
      baseUrl = arg.slice('--url='.length);
    } else if (arg === '--url' && argv[i + 1]) {
      baseUrl = argv[++i];
    } else if (arg.startsWith('--timeout=')) {
      timeoutMs = Number(arg.slice('--timeout='.length));
    } else if (arg === '--timeout' && argv[i + 1]) {
      timeoutMs = Number(argv[++i]);
    } else if (!arg.startsWith('-')) {
      baseUrl = arg;
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(1);
    }
  }

  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    console.error(`[health-check] Invalid URL: "${baseUrl}"`);
    process.exit(1);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    console.error(`[health-check] Unsupported protocol "${parsed.protocol}". Expected http: or https:.`);
    process.exit(1);
  }

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    console.error(`[health-check] Invalid timeout "${timeoutMs}". Expected positive milliseconds.`);
    process.exit(1);
  }

  return {
    baseUrl: parsed.origin,
    legacy,
    timeoutMs,
  };
}

async function checkEndpoint(url, timeoutMs, validate) {
  const startedAt = Date.now();
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'error',
    headers: { Accept: '*/*' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const elapsedMs = Date.now() - startedAt;
  const bodyText = await res.text();
  validate(res, bodyText);
  return { status: res.status, elapsedMs };
}

async function main() {
  const { baseUrl, timeoutMs, legacy } = parseArgs(process.argv.slice(2));
  const checks = [
    legacy ? {
      name: 'Legacy API liveness',
      url: baseUrl + '/',
      validate: (res, bodyText) => {
        if (res.status !== 200 || bodyText.trim() !== 'WebPulse Analytics API is running...') {
          throw new Error('expected the exact legacy WebPulse API response');
        }
      },
    } : {
      name: 'Server health',
      url: `${baseUrl}/health`,
      validate: (res, bodyText) => {
        if (res.status !== 200) {
          throw new Error(`expected HTTP 200, received ${res.status}`);
        }
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error(`expected application/json content-type, received "${contentType}"`);
        }
        let parsed;
        try {
          parsed = JSON.parse(bodyText);
        } catch {
          throw new Error('response body is not valid JSON');
        }
        if (!parsed || parsed.status !== 'ok') {
          throw new Error(`expected JSON status === "ok", received ${JSON.stringify(parsed?.status)}`);
        }
      },
    },
    {
      name: 'Tracker script',
      url: `${baseUrl}/api/v1/track/script.js`,
      validate: (res, bodyText) => {
        if (res.status !== 200) {
          throw new Error(`expected HTTP 200, received ${res.status}`);
        }
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('javascript')) {
          throw new Error(`expected JavaScript content-type, received "${contentType}"`);
        }
        if (!bodyText.trim() || !bodyText.includes('tracker')) {
          throw new Error('response body does not look like the WebPulse tracker bundle');
        }
      },
    },
  ];

  let failed = false;
  for (const check of checks) {
    try {
      const { status, elapsedMs } = await checkEndpoint(check.url, timeoutMs, check.validate);
      console.log(`[health-check] PASS ${check.name} (${check.url}): HTTP ${status} in ${elapsedMs}ms`);
    } catch (err) {
      failed = true;
      console.error(`[health-check] FAIL ${check.name} (${check.url}): ${err.message}`);
    }
  }

  if (failed) {
    process.exit(1);
  }
  console.log(`[health-check] All health checks passed for ${baseUrl}.`);
}

main();
