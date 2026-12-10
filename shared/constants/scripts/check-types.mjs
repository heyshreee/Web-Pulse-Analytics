#!/usr/bin/env node
/**
 * Declaration parity and syntax verification for `@webpulse/constants`.
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');

const indexDts = readFileSync(resolve(pkgRoot, 'src/index.d.ts'), 'utf8');
const runtimeMod = await import(new URL('../src/index.js', import.meta.url));

for (const name of Object.keys(runtimeMod)) {
  const declRegex = new RegExp(`export\\s+declare\\s+(?:const|function)\\s+${name}\\b`);
  if (!declRegex.test(indexDts)) {
    throw new Error(`Missing TypeScript declaration in src/index.d.ts for export "${name}"`);
  }
}

for (const file of ['src/index.js', 'src/plans.js', 'src/domains.js', 'src/routes.js']) {
  const res = spawnSync(process.execPath, ['--check', resolve(pkgRoot, file)], { stdio: 'inherit' });
  if (res.status !== 0) process.exit(res.status || 1);
}

const localTscEntry = resolve(pkgRoot, '../../node_modules/typescript/bin/tsc');
if (existsSync(localTscEntry)) {
  const tscCheck = spawnSync(
    process.execPath,
    [localTscEntry, '--noEmit', '--strict', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', resolve(pkgRoot, 'src/index.d.ts')],
    { stdio: 'inherit' }
  );
  if (tscCheck.status !== 0) process.exit(tscCheck.status || 1);
}

console.log(`@webpulse/constants: verified ${Object.keys(runtimeMod).length} exports and declarations.`);
