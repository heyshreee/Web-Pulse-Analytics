import test from 'node:test';
import assert from 'node:assert/strict';
import ReceiptService from '../src/services/receipt.service.js';
import PDFDocument from 'pdfkit';

test('receipt prints the payment currency and converts paise to rupees in all totals', () => {
    const doc = new PDFDocument();
    const fields = [];
    const write = doc.text.bind(doc);
    doc.text = (value, ...args) => {
        fields.push(value);
        return write(value, ...args);
    };
    ReceiptService._buildReceipt(doc, {
        id: 'pay_123', created_at: 1700000000, method: 'card', currency: 'INR',
        amount: 19900, notes: { planId: 'lite' }
    }, { name: 'Test', email: 'test@example.invalid' });
    doc.end();
    assert.equal(fields.filter(value => value === 'INR 199.00').length, 4);
    assert.ok(fields.includes('WebPulse Analytics Lite Plan'));
});
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dummy-test-key';
process.env.SUPABASE_URL = 'https://example.invalid';
process.env.SUPABASE_SERVICE_KEY = 'dummy';
const { applyPayment, getReceiptPayment } = await import('../src/services/paymentVerification.js');

test('receipt requires an owned, paid ledger entry before contacting Razorpay', async () => {
    const row = { user_id: 'buyer', provider_payment_id: 'pay_123', status: 'paid', plan_id: 'lite' };
    const db = { from(table) {
        assert.equal(table, 'payments');
        let match = true;
        return {
            select() { return this; },
            eq(key, value) { match &&= row[key] === value; return this; },
            maybeSingle() { return { data: match ? row : null }; }
        };
    } };
    let calls = 0;
    const gateway = { payments: { fetch(id) { calls++; return { id }; } } };
    const receipt = (user, id = 'pay_123') => getReceiptPayment(gateway, db, user, id);
    await assert.rejects(receipt('buyer', 'invalid'), { statusCode: 400 });
    await assert.rejects(receipt('other'), { statusCode: 403 });
    await assert.rejects(receipt('buyer', 'pay_456'), { statusCode: 403 });
    row.status = 'pending';
    await assert.rejects(receipt('buyer'), { statusCode: 403 });
    assert.equal(calls, 0);
    row.status = 'paid';
    assert.equal((await receipt('buyer')).notes.planId, 'lite');
    assert.equal(calls, 1);
});
const { createCode, consumeCode } = await import('../src/services/verificationCode.js');
const { getPlanLimits } = await import('../src/config/plans.js');
const amount = getPlanLimits('pro').amount * 100;
const order = { id: 'o', notes: { userId: 'u', planId: 'pro' }, amount, currency: 'INR', status: 'paid' };
const payment = { id: 'p', order_id: 'o', amount, currency: 'INR', status: 'captured', captured: true, amount_refunded: 0 };
function verify(db, purchase = order, receipt = payment) {
    return applyPayment({ orders: { fetch: async () => purchase },
        payments: { fetch: async () => receipt } }, db, 'u', 'o', 'p');
}

test('reject inconsistent provider records before writing', async () => {
    let writes = 0;
    const db = { rpc() { writes++; } };
    for (const patch of [{ notes: {} }, { amount: 0 }, { currency: 'USD' }, { status: 'created' },
        { notes: { userId: 'other', planId: 'pro' } }]) {
        await assert.rejects(verify(db, { ...order, ...patch }));
    }
    for (const patch of [{ amount: 0 }, { currency: 'USD' }, { captured: false },
        { amount_refunded: 1 }, { order_id: 'other' }]) {
        await assert.rejects(verify(db, order, { ...payment, ...patch }));
    }
    await assert.rejects(applyPayment({}, db, 'u', 'o', 'p'), /unavailable/);
    assert.equal(writes, 0);
});

test('payment RPC distinguishes new purchase, duplicate and failed transaction', async () => {
    for (const applied of [true, false]) {
        const result = await verify({ rpc(name, args) {
            assert.equal(name, 'apply_captured_payment');
            assert.deepEqual(args, { p_user: 'u', p_plan: 'pro', p_amount: amount / 100, p_payment: 'p', p_order: 'o' });
            return { data: applied };
        } });
        assert.equal(result.applied, applied);
    }
    await assert.rejects(verify({ rpc: () => ({ error: Error('rollback') }) }), /rollback/);
});

test('verification requires matching unexpired digest and successful conditional write', async () => {
    const email = 'example@example.com';
    const { code, fields } = createCode(email);
    assert.match(code, /^\d{6}$/);
    assert.match(fields.otp_code, /^[a-f0-9]{64}$/);
    const row = { email, ...fields, is_verified: false };
    const db = { from() {
        let match = true;
        return {
            update(values) { this.values = values; return this; },
            eq(key, value) { match &&= row[key] === value; return this; },
            gt(key, value) { match &&= row[key] > value; return this; },
            select() { return this; },
            maybeSingle() { return { data: match ? Object.assign(row, this.values) : null }; }
        };
    } };
    await assert.rejects(consumeCode(db, email, '000000'));
    row.otp_expires_at = new Date(0).toISOString();
    await assert.rejects(consumeCode(db, email, code));
    Object.assign(row, fields);
    await assert.rejects(consumeCode({ from: () => ({ ...db.from(), maybeSingle: () => ({ error: Error('write failed') }) }) }, email, code), /write failed/);
    assert.equal((await consumeCode(db, email, code)).is_verified, true);
    assert.equal(row.otp_code, null);
    await assert.rejects(consumeCode(db, email, code));
});
