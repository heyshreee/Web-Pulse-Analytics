import test from 'node:test';
import assert from 'node:assert/strict';
import { affectedWorkspaces } from './affected-workspaces.mjs';

const packages = {
  'packages/app': { name: 'app', devDependencies: { sdk: '*' } },
  'packages/sdk': { name: 'sdk', dependencies: { common: '*' } },
  'shared/common': { name: 'common' },
  'packages/app2': { name: 'app2' },
  'node_modules/sdk': { link: true },
};

test('includes transitive consumers and respects workspace boundaries', () => {
  assert.deepEqual(affectedWorkspaces(packages, ['shared/common/src/index.js']),
    ['packages/app', 'packages/sdk', 'shared/common']);
  assert.deepEqual(affectedWorkspaces(packages, ['packages/app/test.js']), ['packages/app']);
  assert.deepEqual(affectedWorkspaces(packages, []), []);
});

test('root changes and removed workspaces conservatively affect every workspace', () => {
  for (const path of ['package-lock.json', 'packages/removed/package.json']) {
    assert.deepEqual(affectedWorkspaces(packages, [path]),
      ['packages/app', 'packages/app2', 'packages/sdk', 'shared/common']);
  }
});
