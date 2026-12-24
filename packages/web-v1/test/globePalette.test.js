import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { globe } from '../src/components/globePalette';

test('V1 globe tokens match the marketing canvas in drawing order', () => {
  const demo = readFileSync(new URL('../../marketing/src/components/landing/DemoGlobe.jsx', import.meta.url), 'utf8');
  const colors = demo.match(/#[0-9a-f]{6}/gi);
  expect(colors).toEqual([
    globe.surface, globe.rim, globe.grid, globe.land, globe.highlight, globe.accent, globe.accent,
  ]);
});
