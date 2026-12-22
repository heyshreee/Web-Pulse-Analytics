// Read-only completeness check. Never grants permission or contacts a deployment target.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const evidence = [
  'ci',
  'security',
  'codeql',
  'distributed',
  'restore',
  'migrations',
  'preview',
  'egress',
  'rollback',
  'capacity',
  'operator-alert',
];
export const approvals = ['hosting', 'dns', 'push', 'merge', 'migration', 'deployment', 'rollback'];

export function assess(record, sha, now = Date.now()) {
  const missing = [];
  if (!/^[a-f0-9]{40}$/.test(sha) || record?.revision !== sha) missing.push('revision');
  if (record?.environment !== 'production' || record?.billingHold !== true) missing.push('environment');
  const references = new Set();
  for (const [section, items, expected] of [
    ['evidence', evidence, 'passed'],
    ['approvals', approvals, 'approved'],
  ]) {
    for (const item of items) {
      const entry = record?.[section]?.[item];
      const stamp = Date.parse(entry?.at);
      if (
        entry?.revision !== sha ||
        entry?.result !== expected ||
        typeof entry?.reference !== 'string' ||
        !entry.reference.trim() ||
        references.has(entry.reference.trim()) ||
        !Number.isFinite(stamp) ||
        stamp > now ||
        now - stamp > 86400000
      )
        missing.push(section + '.' + item);
      else references.add(entry.reference.trim());
    }
  }
  return { complete: missing.length === 0, missing };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const record = JSON.parse(readFileSync(process.argv[2], 'utf8'));
    const result = assess(record, sha);
    if (execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim())
      result.missing.push('working-tree');
    console.log(JSON.stringify({ revision: sha, missing: result.missing, manualReviewRequired: true }));
    if (result.missing.length) process.exitCode = 1;
  } catch {
    console.error('A valid release record and Git checkout are required');
    process.exitCode = 1;
  }
}
