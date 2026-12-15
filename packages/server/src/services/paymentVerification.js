import AppError from '../errors/AppError.js';
import { getPlanLimits, normalizePlanId } from '../config/plans.js';

export async function applyPayment(gateway, db, userId, orderId, paymentId) {
    let order, payment;
    try {
        [order, payment] = await Promise.all([
            gateway.orders.fetch(orderId),
            gateway.payments.fetch(paymentId)
        ]);
    } catch {
        throw new AppError(503, 'Payment verification unavailable', 'PAYMENT_UNAVAILABLE');
    }
    if (!userId || order?.notes?.userId !== userId) {
        throw AppError.forbidden('Unable to confirm order ownership');
    }
    const planId = normalizePlanId(order.notes.planId);
    const amount = getPlanLimits(planId).amount;
    if (planId !== order.notes.planId || !Number.isFinite(amount) || amount <= 0 ||
        order.id !== orderId || payment?.id !== paymentId || payment.order_id !== orderId ||
        order.status !== 'paid' || payment.status !== 'captured' || payment.captured !== true ||
        payment.amount_refunded !== 0 || order.currency !== 'INR' || payment.currency !== 'INR' ||
        order.amount !== amount * 100 || payment.amount !== order.amount) {
        throw AppError.badRequest('Payment does not match a completed purchase');
    }
    const { data, error } = await db.rpc('apply_captured_payment', {
        p_user: userId, p_plan: planId, p_amount: amount, p_payment: paymentId, p_order: orderId
    });
    if (error) throw error;
    if (typeof data !== 'boolean') throw new Error('Missing payment result');
    return { planId, amount, applied: data };
}
