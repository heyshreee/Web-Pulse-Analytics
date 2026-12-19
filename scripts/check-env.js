#!/usr/bin/env node
'use strict';

/**
 * Validates WebPulse Analytics environment configuration without EVER printing
 * any variable value.
 *
 * Usage:
 *   node scripts/check-env.js --mode=example [--target=server|v1|v2|marketing|all]
 *   node scripts/check-env.js --mode=env --target=server|v1|v2|marketing|all
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');

const TARGET_MANIFEST = {
  server: {
    dir: 'packages/server',
    envFiles: ['.env', 'packages/server/.env'],
    exampleFile: 'packages/server/.env.example',
    required: ['JWT_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY'],
    requiredInProd: ['FRONTEND_URL', 'FRONTEND_URLS'],
    optional: [
      'NODE_ENV',
      'PORT',
      'BACKEND_URL',
      'FRONTEND_URL',
      'FRONTEND_URLS',
      'V1_FRONTEND_URL',
      'V2_FRONTEND_URL',
      'MARKETING_FRONTEND_URL',
      'COOKIE_DOMAIN',
      'STRICT_ORIGIN_VERIFICATION',
      'REQUIRE_API_KEY_FOR_ANALYTICS',
      'GOOGLE_CLIENT_ID',
      'GOOGLE_CLIENT_SECRET',
      'RAZORPAY_KEY_ID',
      'RAZORPAY_KEY_SECRET',
      'RESEND_API_KEY',
      'RESEND_FROM_EMAIL',
      'SUPPORT_EMAIL',
      'PRIVACY_EMAIL',
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
      'TELEGRAM_BOT_TOKEN',
      'WP_ENVIRONMENT',
      'CLOUD_MODE',
      'BILLING_ENABLED',
      'BILLING_HOLD',
      'WP_MANAGED',
      'PROMOTIONS_ENABLED',
      'COMMUNITY_API_RPM',
      'COMMUNITY_INGESTION_EPS',
      'COMMUNITY_INGESTION_BURST',
      'WP_CLEANUP_MODE',
      'WP_REDIS_REST_URL',
      'WP_REDIS_REST_TOKEN',
      'WP_SOCKET_REDIS_URL',
    ],
  },
  v1: {
    dir: 'packages/web-v1',
    envFiles: ['.env', 'packages/web-v1/.env', 'packages/web-v1/.env.local'],
    exampleFile: 'packages/web-v1/.env.example',
    required: ['VITE_API_URL', 'VITE_MARKETING_URL', 'VITE_V2_APP_URL'],
    requiredInProd: [],
    optional: [
      'VITE_SOCKET_URL',
      'VITE_CDN_URL',
      'VITE_ENABLE_SOCKET',
      'VITE_APP_URL',
      'VITE_V1_APP_URL',
      'VITE_GOOGLE_CLIENT_ID',
      'VITE_RAZORPAY_KEY_ID',
      'BACKEND_URL',
    ],
  },
  v2: {
    dir: 'packages/web-v2',
    envFiles: ['.env', 'packages/web-v2/.env', 'packages/web-v2/.env.local'],
    exampleFile: 'packages/web-v2/.env.example',
    required: ['VITE_API_URL', 'VITE_MARKETING_URL', 'VITE_V1_APP_URL'],
    requiredInProd: [],
    optional: [
      'VITE_SOCKET_URL',
      'VITE_CDN_URL',
      'VITE_ENABLE_SOCKET',
      'VITE_APP_URL',
      'VITE_V2_APP_URL',
      'VITE_GOOGLE_CLIENT_ID',
      'BACKEND_URL',
    ],
  },
  marketing: {
    dir: 'packages/marketing',
    envFiles: ['.env', 'packages/marketing/.env', 'packages/marketing/.env.local'],
    exampleFile: 'packages/marketing/.env.example',
    required: [
      'VITE_API_URL',
      'VITE_APP_URL',
      'VITE_V1_APP_URL',
      'VITE_V2_APP_URL',
      'VITE_MARKETING_URL',
    ],
    requiredInProd: [],
    optional: [
      'VITE_SOCKET_URL',
      'VITE_CDN_URL',
      'VITE_ENABLE_SOCKET',
      'VITE_GOOGLE_CLIENT_ID',
      'BACKEND_URL',
    ],
  },
};

const SERVER_ONLY_SECRETS = new Set([
  'WP_SOCKET_REDIS_URL',
  'WP_REDIS_REST_TOKEN',
  'JWT_SECRET',
  'CSRF_SECRET',
  'SUPABASE_SERVICE_KEY',
  'GOOGLE_CLIENT_SECRET',
  'RAZORPAY_KEY_SECRET',
  'RESEND_API_KEY',
  'CLOUDINARY_API_SECRET',
  'TELEGRAM_BOT_TOKEN',
]);

const FORBIDDEN_FRONTEND_SECRET_KEY_RE = /^VITE_.*(SECRET|SERVICE_KEY|PRIVATE_KEY|PASSWORD|TOKEN)/i;
const LIVE_SECRET_PATTERNS = [
  /sk_live_[A-Za-z0-9]{10,}/,
  /rzp_live_[A-Za-z0-9]{10,}/,
  /\bre_[A-Za-z0-9_]{16,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /AIza[0-9A-Za-z_-]{20,}/,
  /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/,
];

function parseArgs(argv) {
  let mode = 'env';
  let target = 'all';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/check-env.js [--mode=example|env] [--target=server|v1|v2|marketing|all]');
      process.exit(0);
    }
    if (arg.startsWith('--mode=')) {
      mode = arg.slice('--mode='.length);
    } else if (arg === '--mode' && argv[i + 1]) {
      mode = argv[++i];
    } else if (arg.startsWith('--target=')) {
      target = arg.slice('--target='.length);
    } else if (arg === '--target' && argv[i + 1]) {
      target = argv[++i];
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(1);
    }
  }

  if (!['example', 'env'].includes(mode)) {
    console.error(`Invalid --mode "${mode}". Expected "example" or "env".`);
    process.exit(1);
  }

  const validTargets = ['server', 'v1', 'v2', 'marketing', 'all'];
  if (!validTargets.includes(target)) {
    console.error(`Invalid --target "${target}". Expected one of: ${validTargets.join(', ')}.`);
    process.exit(1);
  }

  return { mode, target };
}

function getSelectedTargets(target) {
  return target === 'all' ? ['server', 'v1', 'v2', 'marketing'] : [target];
}

/**
 * Parse env file keys and non-empty presence ONLY. Never retains or returns values.
 */
function readEnvKeyPresence(filePath, { includeCommentedExampleKeys = false } = {}) {
  const keys = new Map();
  if (!fs.existsSync(filePath)) {
    return { exists: false, keys, containsSuspiciousSecretLiteral: false };
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  let containsSuspiciousSecretLiteral = false;
  for (const pattern of LIVE_SECRET_PATTERNS) {
    if (pattern.test(raw)) {
      containsSuspiciousSecretLiteral = true;
      break;
    }
  }

  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('#')) {
      if (includeCommentedExampleKeys) {
        const commentedMatch = /^#\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/.exec(trimmed);
        if (commentedMatch) {
          const key = commentedMatch[1];
          if (!keys.has(key)) keys.set(key, false);
        }
      }
      continue;
    }

    const match = /^(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=(.*)$/.exec(trimmed);
    if (!match) continue;

    const key = match[1];
    let val = match[2].trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1).trim();
    }
    const isNonEmpty = val.length > 0;
    keys.set(key, Boolean(keys.get(key) || isNonEmpty));
  }

  return { exists: true, keys, containsSuspiciousSecretLiteral };
}

function checkFrontendLeakKeys(keyNames, sourceLabel, errors) {
  for (const key of keyNames) {
    if (SERVER_ONLY_SECRETS.has(key) || FORBIDDEN_FRONTEND_SECRET_KEY_RE.test(key)) {
      errors.push(`${sourceLabel}: forbidden server-secret key "${key}" detected in frontend env surface`);
    }
  }
}

function runExampleMode(targets) {
  const errors = [];
  const rootExamplePath = path.join(ROOT_DIR, '.env.example');
  const rootParsed = readEnvKeyPresence(rootExamplePath, { includeCommentedExampleKeys: true });

  if (!rootParsed.exists) {
    console.error('[check-env] Missing root .env.example');
    process.exit(1);
  }

  if (rootParsed.containsSuspiciousSecretLiteral) {
    errors.push('.env.example: appears to contain a live credential pattern; keep dummy placeholders only');
  }

  const rootRaw = fs.readFileSync(rootExamplePath, 'utf8');
  if (!/Server-Only/i.test(rootRaw) || !/Browser-Visible/i.test(rootRaw)) {
    errors.push('.env.example: must clearly classify Server-Only vs Browser-Visible (VITE_*) variables');
  }

  const expectedRootKeys = new Set();
  for (const t of targets) {
    const spec = TARGET_MANIFEST[t];
    for (const k of [...spec.required, ...spec.requiredInProd, ...spec.optional]) {
      expectedRootKeys.add(k);
    }
  }

  const missingInRootExample = [...expectedRootKeys].filter((k) => !rootParsed.keys.has(k));
  if (missingInRootExample.length > 0) {
    errors.push(
      `.env.example: missing documented variable(s): ${missingInRootExample.sort().join(', ')}`
    );
  }

  for (const t of targets) {
    const spec = TARGET_MANIFEST[t];
    const pkgExamplePath = path.join(ROOT_DIR, spec.exampleFile);
    const pkgParsed = readEnvKeyPresence(pkgExamplePath, { includeCommentedExampleKeys: true });

    if (!pkgParsed.exists) {
      errors.push(`${spec.exampleFile}: file is missing`);
      continue;
    }
    if (pkgParsed.containsSuspiciousSecretLiteral) {
      errors.push(`${spec.exampleFile}: appears to contain a live credential pattern`);
    }
    if (t !== 'server') {
      checkFrontendLeakKeys(pkgParsed.keys.keys(), spec.exampleFile, errors);
    }
  }

  if (errors.length > 0) {
    for (const err of errors) {
      console.error(`[check-env] FAIL: ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `[check-env] PASS (mode=example, targets=${targets.join(',')}): verified ${expectedRootKeys.size} documented variable names in .env.example and per-package templates (0 values printed).`
  );
}

function runEnvMode(targets) {
  const errors = [];
  const isProd = process.env.NODE_ENV === 'production';

  for (const t of targets) {
    const spec = TARGET_MANIFEST[t];
    const presentNonEmpty = new Set();

    // Check process.env (presence + non-empty only, never reading/printing value)
    for (const key of Object.keys(process.env)) {
      const val = process.env[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        presentNonEmpty.add(key);
      }
    }

    // Check package-scoped and root .env files (excluding root .env leak check for frontend)
    for (const relPath of spec.envFiles) {
      const fullPath = path.join(ROOT_DIR, relPath);
      const parsed = readEnvKeyPresence(fullPath);
      if (!parsed.exists) continue;

      if (t !== 'server' && relPath !== '.env') {
        checkFrontendLeakKeys(parsed.keys.keys(), relPath, errors);
      }

      for (const [key, nonEmpty] of parsed.keys.entries()) {
        if (nonEmpty) presentNonEmpty.add(key);
      }
    }

    if (t !== 'server') {
      const viteKeysInProcess = Object.keys(process.env).filter((k) => k.startsWith('VITE_'));
      checkFrontendLeakKeys(viteKeysInProcess, `process.env (${t})`, errors);
    }

    const requiredKeys = isProd
      ? [...new Set([...spec.required, ...spec.requiredInProd])]
      : spec.required;

    const missing = requiredKeys.filter((k) => !presentNonEmpty.has(k));
    const configuredOptionalCount = spec.optional.filter((k) => presentNonEmpty.has(k)).length;

    if (missing.length > 0) {
      errors.push(
        `[${t}] Missing required environment variable(s): ${missing.join(', ')}`
      );
    } else {
      console.log(
        `[check-env] OK [${t}]: ${requiredKeys.length}/${requiredKeys.length} required variables present (${configuredOptionalCount}/${spec.optional.length} optional configured; values redacted).`
      );
    }
  }

  if (errors.length > 0) {
    for (const err of errors) {
      console.error(`[check-env] FAIL: ${err}`);
    }
    process.exit(1);
  }

  console.log(`[check-env] PASS (mode=env, targets=${targets.join(',')}).`);
}

const { mode, target } = parseArgs(process.argv.slice(2));
const selectedTargets = getSelectedTargets(target);

if (mode === 'example') {
  runExampleMode(selectedTargets);
} else {
  runEnvMode(selectedTargets);
}
