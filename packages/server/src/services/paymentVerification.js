import { env } from '../config/env.js';
import AppError from '../errors/AppError.js';

export async function getReceiptPayment(gateway, db, userId, id) {
    if (typeof id !== 'string' || !/^pay_[a-zA-Z0-9]+$/.test(id)) {
        throw AppError.badRequest('Invalid payment ID');
    }
    if (!gateway) {
        throw new AppError(503, 'Razorpay payment gateway is not configured', 'PAYMENT_NOT_CONFIGURED');
    }
    // Activity logs can expire. The payment ledger owns the receipt.
    const { data, error } = await db.from('payments')
        .select('plan_id')
        .eq('user_id', userId)
        .eq('provider_payment_id', id)
        .eq('status', 'paid')
        .maybeSingle();
    if (error) throw error;
    if (!data) throw AppError.forbidden('Access denied to this receipt');

    let payment;
    try {
        payment = await gateway.payments.fetch(id);
    } catch {
        throw new AppError(503, 'Receipt temporarily unavailable', 'PAYMENT_UNAVAILABLE');
    }
    if (payment?.id !== id) throw AppError.notFound('Payment not found');
    return { ...payment, notes: { ...payment.notes, planId: data.plan_id } };
}

// Only signed callbacks or a trusted reconciliation job may settle without
// an authenticated buyer. Always refetch evidence, including on retries.
export async function applyPayment(gateway, db, userId, orderId, paymentId, eventPayment = null) {
    if (!userId && !eventPayment) throw AppError.forbidden('Missing payment owner');
    let order, payment;
    try {
        [order, payment] = await Promise.all([gateway.orders.fetch(orderId), gateway.payments.fetch(paymentId)]);
    } catch {
        throw new AppError(503, 'Payment verification unavailable', 'PAYMENT_UNAVAILABLE');
    }
    if (order?.id !== orderId || payment?.id !== paymentId || payment.order_id !== orderId ||
        order.status !== 'paid' || payment.status !== 'captured' || payment.captured !== true ||
        payment.amount_refunded !== 0 || order.currency !== 'INR' || payment.currency !== 'INR' ||
        !Number.isSafeInteger(payment.amount) || payment.amount <= 0 || order.amount !== payment.amount ||
        (eventPayment && eventPayment.amount !== payment.amount)) {
        throw AppError.badRequest('Payment does not match a completed purchase');
    }
    const { userId: owner, planId } = order.notes ?? {};
    if (userId && owner !== userId) throw AppError.forbidden('Unable to confirm order ownership');
    if (userId) {
        const { data, error } = await db.from('payment_orders').select('user_id')
            .eq('provider_order_id', orderId).maybeSingle();
        if (error) throw new AppError(503, 'Payment lookup unavailable', 'PAYMENT_UNAVAILABLE');
        if (data && data.user_id !== userId) throw AppError.forbidden('Unable to confirm order ownership');
    }
    // PostgreSQL matches provider notes, receipt, price and currency against
    // the locked intent. It alone determines the promotion IDs and discount.
    const { data, error } = await db.rpc('reconcile_capture', {
        p_payment: paymentId, p_order: orderId, p_paise: payment.amount, p_currency: payment.currency,
        p_status: payment.status, p_user: typeof owner === 'string' ? owner : null,
        p_plan: typeof planId === 'string' ? planId : null,
        p_receipt: typeof order.receipt === 'string' ? order.receipt : null,
        p_promotions: env.deployment.promotionsEnabled
    });
    if (error || !['applied','duplicate','review','refunded'].includes(data)) {
        throw new AppError(503, 'Payment reconciliation pending', 'PAYMENT_RETRY');
    }
    if (data === 'review' || data === 'refunded') {
        if (eventPayment) return { applied: false, state: data };
        throw new AppError(409, data === 'review' ? 'Payment under review. Do not pay again.' : 'Payment refunded',
            data === 'review' ? 'PAYMENT_REVIEW' : 'PAYMENT_REFUNDED');
    }
    return { planId, amount: payment.amount / 100, applied: data === 'applied' };
}

// Explicit service-side replay only. No public route, timer or refund initiation.
// Review cases require an operator decision before replay.
export async function retryCapture(gateway, db, paymentId) {
    if (!env.deployment.billingEnabled) throw new AppError(503, 'Billing disabled', 'BILLING_DISABLED');
    if (typeof paymentId !== 'string' || !/^pay_[a-zA-Z0-9]+$/.test(paymentId)) {
        throw AppError.badRequest('Invalid payment ID');
    }
    const { data, error } = await db.from('capture_reconciliation')
        .select('provider_order_id,amount_paise,state').eq('provider_payment_id', paymentId).maybeSingle();
    if (error) throw new AppError(503, 'Reconciliation unavailable', 'PAYMENT_UNAVAILABLE');
    if (!data) throw AppError.notFound('Capture not found');
    if (data.state === 'settled' || data.state === 'refunded') return { applied: false, state: data.state };
    return applyPayment(gateway, db, null, data.provider_order_id, paymentId, { amount: Number(data.amount_paise) });
}
