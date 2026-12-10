#!/usr/bin/env node
/**
 * Cross-platform syntax check across src/, scripts/, and tests/.
 */
import { readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function collectFiles(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectFiles(full));
    else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) files.push(full);
  }
  return files;
}

const files = ['src', 'scripts', 'tests']
  .flatMap((sub) => collectFiles(resolve(pkgRoot, sub)))
  .sort();

for (const file of files) {
  const res = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  if (res.status !== 0) process.exit(res.status || 1);
}

console.log(`Lint/syntax check passed for ${files.length} files.`);
