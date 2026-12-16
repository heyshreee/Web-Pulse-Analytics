import { mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_API_BASE_URL,
  TRACKER_SDK_VERSION,
  assertValidApiBaseUrl,
  assertValidTrackingId,
  safeJsonLiteral,
} from './validation.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = resolve(__dirname, '..');
const BROWSER_ENTRY = resolve(__dirname, 'browser/entry.js');
const SERVER_ENTRY = resolve(__dirname, 'index.js');
const TYPES_SOURCE = resolve(__dirname, 'index.d.ts');

/**
 * Bundles the browser tracking SDK via esbuild (and optionally writes dist artifacts).
 */
export async function buildTrackerBundle(options = {}) {
  const {
    outDir = resolve(PACKAGE_ROOT, 'dist'),
    write = false,
    minified = false,
    trackingId,
    apiBaseUrl,
    allowedOrigins,
  } = options || {};

  let normalizedTrackingId;
  if (trackingId !== undefined && trackingId !== null && trackingId !== '') {
    normalizedTrackingId = assertValidTrackingId(trackingId);
  } else if (trackingId === '') {
    normalizedTrackingId = '';
  }

  let normalizedApiBaseUrl;
  if (apiBaseUrl !== undefined) {
    normalizedApiBaseUrl = assertValidApiBaseUrl(apiBaseUrl, { allowedOrigins });
  }

  const esbuild = await import('esbuild');

  const define = {};
  if (normalizedTrackingId !== undefined || normalizedApiBaseUrl !== undefined) {
    define.__WEBPULSE_BOOTSTRAP__ = safeJsonLiteral({
      trackingId: normalizedTrackingId || '',
      apiBaseUrl: normalizedApiBaseUrl || DEFAULT_API_BASE_URL,
    });
  }

  const sharedBrowserConfig = {
    entryPoints: [BROWSER_ENTRY],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2018'],
    define,
  };

  const [unminifiedResult, minifiedResult] = await Promise.all([
    esbuild.build({
      ...sharedBrowserConfig,
      minify: false,
      banner: {
        js: `/*! @webpulse/tracker v${TRACKER_SDK_VERSION} | MIT */`,
      },
    }),
    esbuild.build({
      ...sharedBrowserConfig,
      minify: true,
      banner: {
        js: `/*! @webpulse/tracker v${TRACKER_SDK_VERSION} */`,
      },
    }),
  ]);

  const code = unminifiedResult.outputFiles[0].text;
  const minifiedCode = minifiedResult.outputFiles[0].text;

  if (!write) {
    return {
      version: TRACKER_SDK_VERSION,
      code: minified ? minifiedCode : code,
      unminifiedCode: code,
      minifiedCode,
    };
  }

  mkdirSync(outDir, { recursive: true });
  const trackerPath = resolve(outDir, 'tracker.js');
  const trackerMinPath = resolve(outDir, 'tracker.min.js');
  const indexMjsPath = resolve(outDir, 'index.mjs');
  const indexDtsPath = resolve(outDir, 'index.d.ts');

  writeFileSync(trackerPath, code, 'utf8');
  writeFileSync(trackerMinPath, minifiedCode, 'utf8');

  const serverBundle = await esbuild.build({
    entryPoints: [SERVER_ENTRY],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: ['node20'],
    external: ['esbuild'],
    define: {
      __WEBPULSE_PREBUILT_TRACKER_JS__: JSON.stringify(code),
      __WEBPULSE_PREBUILT_TRACKER_MIN_JS__: JSON.stringify(minifiedCode),
    },
  });

  writeFileSync(indexMjsPath, serverBundle.outputFiles[0].text, 'utf8');
  copyFileSync(TYPES_SOURCE, indexDtsPath);

  return {
    version: TRACKER_SDK_VERSION,
    outDir,
    files: [trackerPath, trackerMinPath, indexMjsPath, indexDtsPath],
    code: minified ? minifiedCode : code,
    unminifiedCode: code,
    minifiedCode,
  };
}
