import { createHash } from 'node:crypto';

/** Compare a bounded provider window against the ledger without changing money or access. */
export async function reconcile(gateway, db, from, to) {
    if (![from, to].every(Number.isSafeInteger) || from < 0 || to <= from || to - from > 86400) {
        throw Error('Expected a window of up to one day');
    }
    const issues = [];
    const seen = new Set();
    for (let skip = 0; skip < 10000; skip += 100) {
        const { items } = await gateway.payments.all({ from, to, skip, count: 100 });
        if (!Array.isArray(items)) throw Error('Invalid payment listing');
        const settled = items.filter(p => ['captured', 'refunded'].includes(p.status) && !seen.has(p.id));
        if (settled.length) {
            const { data, error } = await db.from('payments')
                .select('provider_payment_id,provider_order_id,status,amount,currency')
                .in('provider_payment_id', settled.map(p => p.id));
            if (error) throw error;
            for (const payment of settled) {
                seen.add(payment.id);
                const rows = data.filter(row => row.provider_payment_id === payment.id);
                const row = rows[0];
                let reason;
                if (!row) reason = 'missing';
                else if (rows.length > 1) reason = 'duplicate';
                else if (row.provider_order_id !== payment.order_id || payment.currency !== row.currency ||
                    Math.round(Number(row.amount) * 100) !== payment.amount) reason = 'mismatch';
                else if (payment.amount_refunded > 0 || payment.status === 'refunded') {
                    const status = payment.amount_refunded === payment.amount ? 'refunded' : 'partially_refunded';
                    if (row.status !== status) reason = status;
                } else if (row.status !== 'paid') reason = 'status_mismatch';
                if (reason) issues.push({ reference: createHash('sha256').update(payment.id).digest('hex').slice(0, 16), reason });
            }
        }
        if (items.length < 100) return { checked: seen.size, issues };
    }
    throw Error('Window too large, split into smaller intervals');
}
