#!/usr/bin/env node
/**
 * Frontend syntax, JSX/TSX transform, tsconfig, and local import resolution check.
 * Uses Vite's bundled esbuild transform (and tsc when installed).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.GOMAXPROCS = process.env.GOMAXPROCS || '1';
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || '2';

const { transformWithEsbuild } = await import('vite');

const __dirname = dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = resolve(__dirname, '..');

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (['node_modules', 'dist', '.vite'].includes(entry.name)) return [];
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function resolveModuleTarget(importPath, fromFile) {
  // Vite loads ?raw imports as strings. Resolve and check the underlying file.
  const specifier = importPath.replace(/\?raw$/, '');
  let base;
  if (specifier.startsWith('@/')) {
    base = resolve(PKG_ROOT, 'src', specifier.slice(2));
  } else if (specifier.startsWith('./') || specifier.startsWith('../')) {
    base = resolve(dirname(fromFile), specifier);
  } else {
    return true;
  }

  const candidates = [
    base,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mjs`,
    `${base}.json`,
    `${base}.css`,
    join(base, 'index.js'),
    join(base, 'index.jsx'),
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ];
  return candidates.some((c) => existsSync(c) && statSync(c).isFile());
}

// 1. Validate tsconfig.json
JSON.parse(readFileSync(resolve(PKG_ROOT, 'tsconfig.json'), 'utf8'));

// 2. Gather source, test, script, and root config files
const targets = [
  ...walk(resolve(PKG_ROOT, 'src')),
  ...walk(resolve(PKG_ROOT, 'test')),
  ...walk(resolve(PKG_ROOT, 'scripts')),
  resolve(PKG_ROOT, 'vite.config.js'),
  resolve(PKG_ROOT, 'eslint.config.js'),
].filter((f) => existsSync(f) && /\.(js|jsx|ts|tsx|mjs)$/.test(f));

const IMPORT_RE = /(?:import|export)\s+(?:[^'"\n]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
const LOADERS = { '.js': 'jsx', '.jsx': 'jsx', '.ts': 'ts', '.tsx': 'tsx', '.mjs': 'js' };

for (const file of targets) {
  const ext = extname(file);
  const code = readFileSync(file, 'utf8');
  await transformWithEsbuild(code, file, { loader: LOADERS[ext] || 'js' });

  IMPORT_RE.lastIndex = 0;
  let match;
  while ((match = IMPORT_RE.exec(code)) !== null) {
    const spec = match[1] || match[2];
    if (spec && !resolveModuleTarget(spec, file)) {
      throw new Error(`Unresolved local import "${spec}" in ${file}`);
    }
  }
}

// 3. Run tsc if TypeScript compiler is installed
const tscBin = resolve(PKG_ROOT, '../../node_modules/typescript/bin/tsc');
if (existsSync(tscBin)) {
  const res = spawnSync(process.execPath, [tscBin, '-p', resolve(PKG_ROOT, 'tsconfig.json')], {
    stdio: 'inherit',
  });
  if (res.status !== 0) process.exit(res.status || 1);
}

console.log(`Typecheck passed: verified ${targets.length} JS/JSX/TS/TSX/MJS modules and tsconfig.json.`);
