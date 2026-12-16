// Match a launcher that starts all three Vite apps from the repository root.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { preprocessCSS, resolveConfig } from 'vite';

for (const app of ['marketing', 'web-v1', 'web-v2']) {
  const root = resolve('packages', app);
  const config = await resolveConfig({ root, envDir: false }, 'serve');
  const entry = resolve(root, 'src/index.css');
  const { code } = await preprocessCSS(await readFile(entry, 'utf8'), entry, config);
  assert.ok(/\.flex\s*\{\s*display:\s*flex\b/.test(code), app + ' lacks flex utilities');
  assert.ok(/@media\s*\(min-width:\s*\d+px\)/.test(code) && code.includes('.md\\:'),
    app + ' lacks responsive utilities');
  console.log(app, 'layout and breakpoint utilities generated');
}
