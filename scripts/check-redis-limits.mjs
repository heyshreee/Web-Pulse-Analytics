import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { limitScript } from '../packages/server/src/services/sharedLimits.js';

const container = process.argv[2];
assert.match(container, /^[a-f0-9]{12,64}$/);
function consume(key, burst, id) {
  return execFileSync('docker', ['exec', container, 'redis-cli', '--raw', 'EVAL',
    limitScript, '1', key, '1', String(burst), id], { encoding: 'utf8' })
    .trim().split(/\s+/).map(Number);
}
assert.deepEqual(consume('api', 0, 'a'), [1, 0, 0]);
assert.equal(consume('api', 0, 'b')[0], 0);
assert.deepEqual(consume('events', 2, 'a'), [1, 1, 0]);
assert.deepEqual(consume('events', 2, 'b'), [1, 0, 0]);
assert.deepEqual(consume('events', 2, 'c'), [0, 0, 1]);
await new Promise(resolve => setTimeout(resolve, 1100));
assert.equal(consume('events', 2, 'd')[0], 1);
