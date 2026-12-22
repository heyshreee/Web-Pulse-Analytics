import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextIncidentState, statusFields, statusLink } from '../src/status.js';
test('status field conversions preserve UTC, multiple components and visibility', () => {
  assert.deepEqual(
    statusFields([
      ['componentIds', 'a'],
      ['componentIds', 'b'],
      ['visible', 'false'],
      ['position', '0'],
      ['monogram', ' ab '],
      ['internalNote', '  '],
      ['startsAt', '2026-01-01T10:23'],
    ]),
    {
      componentIds: ['a', 'b'],
      visible: false,
      position: 0,
      monogram: 'AB',
      startsAt: '2026-01-01T10:23:00.000Z',
    },
  );
  assert.equal(nextIncidentState('monitoring'), 'resolved');
  assert.equal(nextIncidentState('resolved'), null);
});
test('status links use an origin without credentials or paths', () => {
  assert.equal(statusLink('https://status.example.test', 'demo'), 'https://status.example.test/p/demo');
  for (const origin of [
    'http://example.test',
    'https://name@status.test',
    'https://status.test/sub',
    'javascript:x',
  ])
    assert.equal(statusLink(origin, 'demo'), null);
});
