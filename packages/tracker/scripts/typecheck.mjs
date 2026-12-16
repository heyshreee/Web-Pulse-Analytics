import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = resolve(__dirname, '..');

function walkFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walkFiles(full) : [full];
  });
}

const jsFiles = [
  ...walkFiles(resolve(PACKAGE_ROOT, 'src')),
  ...walkFiles(resolve(PACKAGE_ROOT, 'scripts')),
  ...walkFiles(resolve(PACKAGE_ROOT, 'tests')),
  ...(existsSync(resolve(PACKAGE_ROOT, 'dist/tracker.js')) ? [resolve(PACKAGE_ROOT, 'dist/tracker.js')] : []),
  ...(existsSync(resolve(PACKAGE_ROOT, 'dist/tracker.min.js')) ? [resolve(PACKAGE_ROOT, 'dist/tracker.min.js')] : []),
  ...(existsSync(resolve(PACKAGE_ROOT, 'dist/index.mjs')) ? [resolve(PACKAGE_ROOT, 'dist/index.mjs')] : []),
].filter((file) => file.endsWith('.js') || file.endsWith('.mjs'));

for (const file of jsFiles) {
  const res = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  if (res.status !== 0) {
    console.error(`Syntax check failed for ${file}`);
    process.exit(res.status || 1);
  }
}

// Verify tsconfig.json is valid JSON
JSON.parse(readFileSync(resolve(PACKAGE_ROOT, 'tsconfig.json'), 'utf8'));

// Verify every runtime export in src/index.js has a TypeScript declaration in src/index.d.ts
const runtimeExports = Object.keys(await import('../src/index.js'));
const dtsContent = readFileSync(resolve(PACKAGE_ROOT, 'src/index.d.ts'), 'utf8');

for (const sym of runtimeExports) {
  const declPattern = new RegExp(`export\\s+declare\\s+(?:const|function|class)\\s+${sym}\\b`);
  if (!declPattern.test(dtsContent)) {
    console.error(`Missing TypeScript declaration in src/index.d.ts for export "${sym}"`);
    process.exit(1);
  }
}

console.log(
  `Typecheck passed: ${jsFiles.length} JS/MJS files syntax-checked, ${runtimeExports.length} exports matched src/index.d.ts.`
);
