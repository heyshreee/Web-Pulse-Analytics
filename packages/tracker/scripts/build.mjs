import { buildTrackerBundle } from '../src/build.js';

const result = await buildTrackerBundle({ write: true });

console.log(
  `Built @webpulse/tracker v${result.version}: ` +
    `tracker.js (${Buffer.byteLength(result.unminifiedCode)} B), ` +
    `tracker.min.js (${Buffer.byteLength(result.minifiedCode)} B), ` +
    `index.mjs`
);
