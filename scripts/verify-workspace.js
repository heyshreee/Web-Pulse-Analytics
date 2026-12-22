#!/usr/bin/env node
'use strict';

/**
 * Verifies WebPulse Analytics npm workspace integrity:
 * - All workspace packages exist with expected package names and non-empty scripts
 * - Root VERSION file matches root package.json version
 * - Root package-lock.json covers all workspaces and no per-package lockfiles exist
 * - @webpulse/tracker has zero forbidden deps (React, Supabase, Node built-ins in browser SDK)
 * - Root package.json scripts reference real workspace package names and existing files
 *
 * Usage: node scripts/verify-workspace.js
 */

const fs = require('node:fs');
const path = require('node:path');
const { builtinModules } = require('node:module');

const ROOT_DIR = path.resolve(__dirname, '..');

const EXPECTED_WORKSPACES = [
  { dir: 'packages/web-v1', name: 'webpulse-v1' },
  { dir: 'packages/web-v2', name: 'webpulse-v2' },
  { dir: 'packages/marketing', name: 'webpulse-marketing' },
  { dir: 'packages/server', name: '@webpulse/server' },
  { dir: 'packages/status-worker', name: '@webpulse/status-worker' },
  { dir: 'packages/status-web', name: '@webpulse/status-web' },
  { dir: 'packages/tracker', name: '@webpulse/tracker' },
  { dir: 'shared/types', name: '@webpulse/types' },
  { dir: 'shared/constants', name: '@webpulse/constants' },
  { dir: 'shared/utilities', name: '@webpulse/utilities' },
];

const TRACKER_FORBIDDEN_PACKAGES = new Set([
  'react',
  'react-dom',
  '@supabase/supabase-js',
  'express',
  'socket.io',
  'socket.io-client',
  'vite',
  '@webpulse/server',
]);

const NODE_BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((m) => (m.startsWith('node:') ? m : `node:${m}`)),
]);

function readJson(filePath, label, errors) {
  if (!fs.existsSync(filePath)) {
    errors.push(`Missing file: ${label}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${label}: ${err.message}`);
    return null;
  }
}

function walkJsFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkJsFiles(fullPath));
    } else if (/\.(?:js|mjs|cjs|ts|tsx|jsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function extractModuleSpecifiers(code) {
  const specifiers = [];
  const patterns = [
    /\bimport\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bexport\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) {
    let match;
    while ((match = re.exec(code)) !== null) {
      specifiers.push(match[1]);
    }
  }
  return specifiers;
}

function main() {
  const errors = [];

  // 1. Verify VERSION == root package.json version
  const versionPath = path.join(ROOT_DIR, 'VERSION');
  if (!fs.existsSync(versionPath)) {
    errors.push('Missing root VERSION file');
  }
  const versionText = fs.existsSync(versionPath) ? fs.readFileSync(versionPath, 'utf8').trim() : '';
  if (versionText && !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(versionText)) {
    errors.push(`Invalid semver in VERSION: "${versionText}"`);
  }

  const rootPkg = readJson(path.join(ROOT_DIR, 'package.json'), 'package.json', errors);
  if (rootPkg) {
    if (rootPkg.private !== true) {
      errors.push('Root package.json must set "private": true');
    }
    if (versionText && rootPkg.version !== versionText) {
      errors.push(`Version mismatch: VERSION="${versionText}" vs package.json version="${rootPkg.version}"`);
    }
    if (
      !Array.isArray(rootPkg.workspaces) ||
      !rootPkg.workspaces.includes('packages/*') ||
      !rootPkg.workspaces.includes('shared/*')
    ) {
      errors.push('Root package.json "workspaces" must include "packages/*" and "shared/*"');
    }
  }

  // 2. Verify root package-lock.json
  const lockPkg = readJson(path.join(ROOT_DIR, 'package-lock.json'), 'package-lock.json', errors);
  const lockPackages = lockPkg && typeof lockPkg.packages === 'object' ? lockPkg.packages : null;

  // 3. Verify all workspace packages
  const actualWorkspaceNames = new Set();
  for (const ws of EXPECTED_WORKSPACES) {
    const pkgPath = path.join(ROOT_DIR, ws.dir, 'package.json');
    const pkg = readJson(pkgPath, `${ws.dir}/package.json`, errors);
    const perPkgLock = path.join(ROOT_DIR, ws.dir, 'package-lock.json');
    if (fs.existsSync(perPkgLock)) {
      errors.push(`Per-package lockfile must not exist: ${ws.dir}/package-lock.json`);
    }

    if (lockPackages && !lockPackages[ws.dir]) {
      errors.push(`Root package-lock.json is missing workspace entry: ${ws.dir}`);
    }

    if (!pkg) continue;

    if (pkg.name !== ws.name) {
      errors.push(`${ws.dir}/package.json: expected name "${ws.name}", got "${pkg.name}"`);
    }
    if (actualWorkspaceNames.has(pkg.name)) {
      errors.push(`Duplicate workspace package name: "${pkg.name}"`);
    }
    actualWorkspaceNames.add(pkg.name);

    if (typeof pkg.version !== 'string' || !pkg.version.trim()) {
      errors.push(`${ws.dir}/package.json: missing non-empty "version"`);
    }

    if (!pkg.scripts || typeof pkg.scripts !== 'object' || Object.keys(pkg.scripts).length === 0) {
      errors.push(`${ws.dir}/package.json: "scripts" must be a non-empty object`);
    } else {
      for (const [scriptName, cmd] of Object.entries(pkg.scripts)) {
        if (typeof cmd !== 'string' || !cmd.trim()) {
          errors.push(`${ws.dir}/package.json: script "${scriptName}" is empty`);
        }
      }
    }
  }

  // 4. Verify @webpulse/tracker isolation (zero React/Supabase/Node built-ins in browser SDK)
  const trackerPkg = readJson(
    path.join(ROOT_DIR, 'packages/tracker/package.json'),
    'packages/tracker/package.json',
    errors
  );
  if (trackerPkg) {
    const runtimeDeps = trackerPkg.dependencies ? Object.keys(trackerPkg.dependencies) : [];
    if (runtimeDeps.length > 0) {
      errors.push(
        `packages/tracker/package.json must have zero runtime dependencies (found: ${runtimeDeps.join(', ')})`
      );
    }
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      const deps = trackerPkg[field];
      if (!deps || typeof deps !== 'object') continue;
      for (const depName of Object.keys(deps)) {
        if (TRACKER_FORBIDDEN_PACKAGES.has(depName)) {
          errors.push(`packages/tracker/package.json ${field} contains forbidden dependency "${depName}"`);
        }
      }
    }
  }

  const trackerSrcFiles = walkJsFiles(path.join(ROOT_DIR, 'packages/tracker/src'));
  if (trackerSrcFiles.length === 0) {
    errors.push('packages/tracker/src contains no source files');
  }
  const browserPrefix = path.join(ROOT_DIR, 'packages/tracker/src/browser') + path.sep;
  for (const file of trackerSrcFiles) {
    const rel = path.relative(ROOT_DIR, file);
    const code = fs.readFileSync(file, 'utf8');
    const specifiers = extractModuleSpecifiers(code);
    const isBrowserSource = file.startsWith(browserPrefix);

    for (const spec of specifiers) {
      const basePkg = spec.startsWith('@')
        ? spec.split('/').slice(0, 2).join('/')
        : spec.split('/')[0];

      if (TRACKER_FORBIDDEN_PACKAGES.has(spec) || TRACKER_FORBIDDEN_PACKAGES.has(basePkg)) {
        errors.push(`${rel}: forbidden import "${spec}"`);
      }

      if (isBrowserSource) {
        if (spec.startsWith('node:') || NODE_BUILTINS.has(spec) || NODE_BUILTINS.has(basePkg)) {
          errors.push(`${rel}: browser tracker SDK must not import Node built-in "${spec}"`);
        } else if (!spec.startsWith('./') && !spec.startsWith('../')) {
          errors.push(`${rel}: browser tracker SDK must not import external package "${spec}"`);
        }
      }
    }
  }

  // 5. Verify @webpulse/constants has zero external runtime dependencies
  const constantsPkg = readJson(
    path.join(ROOT_DIR, 'shared/constants/package.json'),
    'shared/constants/package.json',
    errors
  );
  if (constantsPkg && constantsPkg.dependencies && Object.keys(constantsPkg.dependencies).length > 0) {
    errors.push('shared/constants/package.json must have zero runtime dependencies');
  }

  // 6. Verify root package.json scripts reference actual workspace names & existing script files
  if (!rootPkg || !rootPkg.scripts || typeof rootPkg.scripts !== 'object' || Object.keys(rootPkg.scripts).length === 0) {
    errors.push('Root package.json "scripts" must be non-empty');
  } else {
    for (const [scriptName, cmd] of Object.entries(rootPkg.scripts)) {
      if (typeof cmd !== 'string' || !cmd.trim()) {
        errors.push(`Root script "${scriptName}" is empty`);
        continue;
      }

      if (/\b(?:apps|backend)\//.test(cmd)) {
        errors.push(`Root script "${scriptName}" references legacy path in "${cmd}"`);
      }

      const wsMatches = [...cmd.matchAll(/(?:--workspace=|-w\s+)([^\s]+)/g)];
      for (const match of wsMatches) {
        const wsName = match[1].replace(/^['"]|['"]$/g, '');
        if (!actualWorkspaceNames.has(wsName)) {
          errors.push(
            `Root script "${scriptName}" references unknown workspace "${wsName}" (valid: ${[...actualWorkspaceNames].join(', ')})`
          );
        }
      }

      const npmRunMatches = [...cmd.matchAll(/\bnpm\s+run\s+([A-Za-z0-9:_-]+)/g)];
      for (const match of npmRunMatches) {
        const targetScript = match[1];
        if (!Object.prototype.hasOwnProperty.call(rootPkg.scripts, targetScript)) {
          errors.push(`Root script "${scriptName}" calls undefined root script "${targetScript}"`);
        }
      }

      const nodeFileMatches = [...cmd.matchAll(/\bnode\s+(scripts\/[^\s]+)/g)];
      for (const match of nodeFileMatches) {
        const relScriptPath = match[1];
        if (!fs.existsSync(path.join(ROOT_DIR, relScriptPath))) {
          errors.push(`Root script "${scriptName}" references missing file "${relScriptPath}"`);
        }
      }
    }
  }

  if (errors.length > 0) {
    for (const err of errors) {
      console.error(`[verify-workspace] FAIL: ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `[verify-workspace] PASS: verified ${EXPECTED_WORKSPACES.length} workspaces, VERSION=${versionText}, @webpulse/tracker isolation, and ${Object.keys(rootPkg.scripts).length} root scripts.`
  );
}

main();
