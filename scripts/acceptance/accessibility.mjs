// Optional local WCAG scan. No DOM text, user data or HTML is written to disk.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function accessibilityAudit(directory, cloud, includeBeta = true) {
  const require = createRequire(import.meta.url);
  const path = require.resolve('axe-core/axe.min.js');
  const evidence = { version: require('axe-core/package.json').version, pages: [], passed: false };
  const required = new Set();
  const labels = ['marketing', 'docs', 'register', 'login', ...(includeBeta ? ['beta'] : []), 'dashboard', 'analytics'];
  if (cloud) labels.push('billing');
  for (const label of labels)
    for (const theme of ['dark', 'light'])
      for (const size of ['390x844', '1440x900']) required.add(`${label}-${theme}-${size}`);
  const persist = () =>
    writeFileSync(join(directory, 'accessibility.json'), JSON.stringify(evidence, null, 2));
  persist();
  return {
    async scan(page, key) {
      if (!required.has(key)) return;
      if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ path });
      const result = await page.evaluate(async () => {
        const { violations, passes, incomplete } = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          iframes: false,
        });
        return {
          passes: passes.length,
          incomplete: incomplete.map((item) => item.id),
          violations: violations.map(({ id, impact, nodes }) => ({
            id,
            impact,
            count: nodes.length,
            elements: [...new Set(nodes.map(({ html }) => html.match(/^<([\w-]+)/)?.[1]))],
            // Keep only CSS hints and color values from the synthetic page.
            styles: [...new Set(nodes.map(({ html, any }) => {
              const classes = html.match(/ class="([^"]+)"/)?.[1]?.split(/\s+/).slice(0, 3) || [];
              const colors = any.find(({ data }) => data?.fgColor)?.data;
              return [...classes, colors?.fgColor, colors?.bgColor].filter(Boolean).join(' ');
            }))],
          })),
        };
      });
      evidence.pages.push({ key, ...result });
      required.delete(key);
      persist();
    },
    finish() {
      evidence.missing = [...required];
      evidence.passed = required.size === 0 && evidence.pages.every((p) => !p.violations.length);
      persist();
      if (!evidence.passed) process.exitCode = 1;
      console.log('Automated accessibility scan passed', evidence.passed);
      return evidence.passed;
    },
  };
}
