import { env } from '../config/env.js';
import { getPlanLimits } from '../config/plans.js';
import AppError from '../errors/AppError.js';
import { isUuid } from '../utils/uuid.js';

const quoteErrors = new Set(['INVALID_CHECKOUT', 'INVALID_COUPON', 'COUPON_NOT_APPLICABLE', 'INVALID_OFFER', 'INVALID_DISCOUNT']);

export function paise(value) {
    const amount = Math.round(Number(value) * 100);
    if (!Number.isSafeInteger(amount) || amount < 0 || amount / 100 !== Number(value)) {
        throw AppError.badRequest('Invalid checkout amount');
    }
    return amount;
}

export async function checkout(db, gateway, userId, body, create) {
    const { planId, couponCode, offerId } = body ?? {};
    if (!['lite', 'pro', 'max'].includes(planId) ||
        Object.keys(body).some(key => !['planId', 'couponCode', 'offerId'].includes(key)) ||
        (couponCode !== undefined && offerId !== undefined)) {
        throw AppError.badRequest('Select a paid plan and at most one promotion', 'INVALID_CHECKOUT');
    }
    if (couponCode !== undefined && (typeof couponCode !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(couponCode.trim()))) {
        throw AppError.badRequest('Invalid coupon code', 'INVALID_COUPON');
    }
    if (offerId !== undefined && !isUuid(offerId)) throw AppError.badRequest('Invalid offer', 'INVALID_OFFER');
    if (!env.deployment.billingEnabled || ((!create || couponCode || offerId) && !env.deployment.promotionsEnabled)) {
        throw new AppError(503, 'Billing is disabled', 'BILLING_DISABLED');
    }
    const { data, error } = await db.rpc('quote_checkout', {
        p_user: userId, p_plan: planId, p_code: couponCode?.trim().toUpperCase() ?? null,
        p_offer: offerId ?? null, p_create: create
    });
    if (error) {
        if (quoteErrors.has(error.message)) throw AppError.badRequest('Promotion unavailable for this plan', error.message);
        throw error;
    }
    const { intentId, ...quote } = data;
    // A conditional update releases the hold only while this intent is unbound.
    // A concurrent successful bind is left intact. Expiry covers a DB outage.
    const release = async () => {
        if (!create || !isUuid(intentId)) return;
        const result = await db.from('payment_orders').update({ status: 'failed' })
            .eq('id', intentId).eq('user_id', userId).eq('status', 'created').is('provider_order_id', null);
        if (result?.error) throw new AppError(503, 'Checkout unavailable', 'CHECKOUT_UNAVAILABLE');
    };
    const amount = paise(quote.finalAmount);
    if (quote.planId !== planId || quote.currency !== 'INR' || amount < 100 ||
        quote.grossAmount !== getPlanLimits(planId).amount ||
        paise(quote.grossAmount) !== amount + paise(quote.discountAmount) ||
        Boolean(couponCode || offerId) !== (quote.discountAmount > 0)) {
        await release();
        throw new Error('Invalid checkout quote');
    }
    if (!create) return { quote };
    if (!isUuid(intentId)) throw new Error('Missing checkout intent');
    let order;
    try {
        order = await gateway.orders.create({
            amount, currency: 'INR', receipt: intentId, notes: { userId, planId }
        });
        if (typeof order?.id !== 'string' || !/^order_[a-zA-Z0-9]+$/.test(order.id) || order.amount !== amount || order.currency !== 'INR' ||
            order.receipt !== intentId || order.status !== 'created') throw new Error('Unexpected order');
    } catch {
        await release();
        throw new AppError(502, 'Payment gateway unavailable', 'PAYMENT_GATEWAY_ERROR');
    }
    const bound = await db.from('payment_orders').update({ provider_order_id: order.id })
        .eq('id', intentId).eq('user_id', userId).eq('status', 'created').is('provider_order_id', null).select('id').single();
    if (bound.error || bound.data?.id !== intentId) {
        await release();
        throw new AppError(503, 'Unable to bind checkout order', 'CHECKOUT_UNAVAILABLE');
    }
    // Keep internal receipt IDs, buyer notes and other provider metadata server-side.
    const { id, currency, status } = order;
    return { order: { id, amount, currency, status }, quote, keyId: env.razorpayKeyId };
}
