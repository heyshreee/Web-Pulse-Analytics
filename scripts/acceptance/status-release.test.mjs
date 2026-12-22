import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assess, evidence, approvals } from '../status-release-check.mjs';

test('release checklist binds distinct decisions and checks to the same candidate', () => {
  const revision = '1'.repeat(40);
  const now = Date.now();
  const entries = (items, result) =>
    Object.fromEntries(
      items.map((item) => [
        item,
        { revision, result, reference: result + '-' + item, at: new Date(now).toISOString() },
      ]),
    );
  const record = {
    revision,
    environment: 'production',
    billingHold: true,
    evidence: entries(evidence, 'passed'),
    approvals: entries(approvals, 'approved'),
  };
  assert.ok(assess(record, revision, now).complete);
  assert.ok(!assess({ ...record, environment: 'local' }, revision, now).complete);
  assert.ok(!assess(record, revision, now + 86400001).complete);
  assert.ok(!assess(record, '2'.repeat(40), now).complete);
  record.approvals.dns.reference = record.approvals.hosting.reference;
  delete record.approvals.deployment;
  record.evidence.codeql.revision = '2'.repeat(40);
  assert.deepEqual(assess(record, revision, now).missing, [
    'evidence.codeql',
    'approvals.dns',
    'approvals.deployment',
  ]);
});
