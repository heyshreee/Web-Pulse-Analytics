import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcile } from '../src/services/reconciliation.js';

test('reconcile paginates, flags missing records and refunds, and redacts payment identifiers', async () => {
    const items = Array.from({ length: 101 }, (_, i) => ({
        id: 'private-' + i, order_id: 'order', amount: 10000, currency: 'INR',
        amount_refunded: i === 1 ? 500 : i === 2 ? 10000 : 0, status: i === 2 ? 'refunded' : 'captured'
    }));
    const gateway = { payments: { all: ({ skip, count }) => ({ items: items.slice(skip, skip + count) }) } };
    const db = { from() { return this; }, select() { return this; }, in(_, ids) {
        return { data: ids.filter(id => id !== 'private-100').map(id => ({
            provider_payment_id: id, provider_order_id: 'order', amount: 100, currency: 'INR', status: 'paid'
        })) };
    } };
    const report = await reconcile(gateway, db, 1, 100);
    assert.equal(report.checked, 101);
    assert.deepEqual(report.issues.map(i => i.reason), ['partially_refunded', 'refunded', 'missing']);
    assert.equal(JSON.stringify(report).includes('private-'), false);
    await assert.rejects(reconcile(gateway, db, 0, 90000), /window/);
});
