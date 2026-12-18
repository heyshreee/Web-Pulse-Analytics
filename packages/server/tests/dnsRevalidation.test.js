import assert from 'node:assert/strict';
import test from 'node:test';
import { revalidateDns } from '../src/services/dnsRevalidation.js';

test('scheduled checks separate missing TXT from outages and use both supported DNS locations', async () => {
  const calls = [];
  const filters = [];
  const db = {
    from(table) { assert.equal(table, 'project_origins'); return this; },
    select() { return this; },
    eq(...args) { filters.push(args); return this; },
    lte(column) { assert.equal(column, 'dns_next_check_at'); return this; },
    order() { return this; },
    limit() {
      return { data: ['down', 'missing', 'wrong', 'fallback', 'split'].map(id => ({
        id, hostname: id + '.example', verification_token: 'expected', updated_at: 'version',
      })) };
    },
    rpc(name, args) { calls.push([name, args]); return {}; },
  };
  await revalidateDns(db, async host => {
    if (host.includes('down')) throw Object.assign(new Error(), { code: 'ETIMEOUT' });
    if (host.includes('missing')) throw Object.assign(new Error(), { code: 'ENODATA' });
    if (host === 'fallback.example') return [['expected']];
    if (host.includes('split')) return [['webpulse-verification=', 'expected']];
    return [['wrong']];
  });
  assert.deepEqual(filters, [['status', 'verified'], ['verification_method', 'dns_txt']]);
  assert.equal(calls.length, 5);
  for (const [name, args] of calls) {
    assert.equal(name, 'record_dns_check');
    assert.equal(args.p_updated_at, 'version');
    assert.equal(args.p_result, ({ down: 'retry', missing: 'missing', wrong: 'missing', fallback: 'match', split: 'match' })[args.p_id]);
  }
});
