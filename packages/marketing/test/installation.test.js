import { expect, test } from 'vitest';
import { installationSnippet } from '../src/utils/installation';

test('generates one auto-tracking tag for private infrastructure', () => {
  const { code } = installationSnippet('https://assets.example.org/', 'http://localhost:3000', 'trk_example');
  expect(code).toEqual(`<script defer
  src="https://assets.example.org/tracker.js"
  data-api="http://localhost:3000/api/v1"
  data-site="trk_example"></script>`);
  expect(installationSnippet('https://site.test', 'https://api.test', '').code).toContain('YOUR_TRACKING_ID');
});

test.each(['http://remote.test', 'https://name:pass@test.dev', 'https://test.dev/path',
  'javascript:alert(1)', 'https://test.dev/?x=1', 'https://test.dev" onload="', 'https://test.dev:65536'])(
  'rejects unsafe origin %s', value => {
    expect(installationSnippet(value, 'https://api.test', '').code).toBeUndefined();
    expect(installationSnippet('https://assets.test', value, '').code).toBeUndefined();
  });

test.each(['auto', 'wpk_private', 'trk_123456" onload="'])('rejects non-public ID %s', id => {
  expect(installationSnippet('https://site.test', 'https://api.test', id).error).toContain('public tracking ID');
});
