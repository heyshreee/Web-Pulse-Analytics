#!/usr/bin/env node
/**
 * Declaration and JS syntax verification for `@webpulse/types`.
 * Runs `tsc --noEmit` when TypeScript is available and always performs
 * deterministic structural validation on `.d.ts`, `tsconfig.json`, and ESM exports.
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');

function assertBalancedDelimiters(source, label) {
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inSingle) {
      if (ch === '\\') i += 1;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inDouble = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
    } else if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
    } else if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth -= 1;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth -= 1;
    }

    if (braceDepth < 0 || parenDepth < 0 || bracketDepth < 0) {
      throw new Error(`Unmatched closing delimiter in ${label} at offset ${i}`);
    }
  }

  if (braceDepth !== 0 || parenDepth !== 0 || bracketDepth !== 0 || inSingle || inDouble || inBlockComment) {
    throw new Error(`Unclosed delimiter or literal in ${label}`);
  }
}

const tsconfig = JSON.parse(readFileSync(resolve(pkgRoot, 'tsconfig.json'), 'utf8'));
if (!tsconfig.compilerOptions?.strict || !tsconfig.compilerOptions?.noEmit) {
  throw new Error('tsconfig.json must enforce strict and noEmit compilerOptions');
}

const dbDts = readFileSync(resolve(pkgRoot, 'src/database.d.ts'), 'utf8');
const indexDts = readFileSync(resolve(pkgRoot, 'src/index.d.ts'), 'utf8');

assertBalancedDelimiters(dbDts, 'src/database.d.ts');
assertBalancedDelimiters(indexDts, 'src/index.d.ts');

const syntaxRes = spawnSync(process.execPath, ['--check', resolve(pkgRoot, 'src/index.js')], {
  stdio: 'inherit',
});
if (syntaxRes.status !== 0) {
  process.exit(syntaxRes.status || 1);
}

const runtimeMod = await import(new URL('../src/index.js', import.meta.url));
for (const table of runtimeMod.SUPABASE_TABLE_NAMES) {
  const tableRegex = new RegExp(`\\b${table}:\\s*\\{`);
  if (!tableRegex.test(dbDts)) {
    throw new Error(`Missing table definition in src/database.d.ts: ${table}`);
  }
}

for (const symbol of ['PlanId', 'PlanCatalogEntry', 'ApiSuccess', 'ApiError', 'TrackingEventPayload']) {
  const exportRegex = new RegExp(`export\\s+(?:type|interface)\\s+${symbol}\\b`);
  if (!exportRegex.test(indexDts)) {
    throw new Error(`Missing exported type in src/index.d.ts: ${symbol}`);
  }
}

const localTscEntry = resolve(pkgRoot, '../../node_modules/typescript/bin/tsc');
const tscCheck = existsSync(localTscEntry)
  ? spawnSync(process.execPath, [localTscEntry, '--noEmit', '-p', resolve(pkgRoot, 'tsconfig.json')], {
      stdio: 'pipe',
    })
  : spawnSync(process.platform === 'win32' ? 'tsc.cmd' : 'tsc', ['--noEmit', '-p', resolve(pkgRoot, 'tsconfig.json')], {
      stdio: 'pipe',
    });
if (tscCheck.status === 0) {
  console.log('@webpulse/types: tsc --noEmit and structural checks passed.');
} else if (tscCheck.error || /not recognized|not found|ENOENT/i.test(String(tscCheck.stderr || ''))) {
  console.log('@webpulse/types: structural declaration & syntax check passed (tsc binary not installed in workspace).');
} else {
  process.stderr.write(tscCheck.stderr || '');
  process.stdout.write(tscCheck.stdout || '');
  process.exit(tscCheck.status || 1);
}
