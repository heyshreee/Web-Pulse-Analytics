import assert from 'node:assert/strict';

export const required = [
  'Isolated backend + DB + PostgREST startup',
  'Vite frontends startup',
  'Marketing homepage',
  'Marketing pricing',
  'Marketing docs',
  'registration',
  'projects',
  'tracking',
  'routes',
  'responsive',
  'team',
  'password',
  'logout',
  'restart',
  'billing',
];

export function checkRoute(actual, expected, heading, content) {
  assert.equal(actual, expected, 'Unexpected route redirect');
  assert.ok(heading && content, 'Required route content missing');
}

export function finish(summary) {
  const phases = [...required];
  if (summary.includeBeta !== false) phases.push('beta');
  if (summary.audit) phases.push('accessibility');
  if (summary.edition === 'community') phases.push('Community null plan (no commercial quotas)');
  if (summary.edition === 'cloud') phases.push('Cloud default Nano plan', 'Nano restricted');
  if (summary.hosted)
    phases.push('Hosted cancel', 'Hosted failure', 'Hosted success', 'Hosted receipt and downgrade');
  summary.missing = phases.filter((name) => !summary.steps.some((s) => s.name === name && s.ok === true));
  summary.passed =
    !summary.failure &&
    summary.steps.every((s) => s.ok === true) &&
    [
      'missing',
      'consoleErrors',
      'pageErrors',
      'networkFailures',
      'blockedProductionAttempts',
      'overflows',
    ].every((key) => summary[key].length === 0);
  if (!summary.passed) process.exitCode = 1;
  return summary;
}
