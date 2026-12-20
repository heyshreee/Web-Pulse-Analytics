import { applyPayment, getReceiptPayment } from '../services/paymentVerification.js';
import razorpay from '../config/razorpay.js';
import { env } from '../config/env.js';
import crypto from 'crypto';
import supabase from '../config/supabase.js';
import ActivityLogService from '../services/activity.service.js';
import { checkout } from '../services/checkout.js';
import { listPublicPlans } from '../config/plans.js';
import EmailService from '../services/email.service.js';
import ReceiptService from '../services/receipt.service.js';
import asyncHandler from '../utils/asyncHandler.js';
import AppError from '../errors/AppError.js';

export const getPlans = asyncHandler(async (req, res) => {
    const plans = listPublicPlans();
    res.json(plans);
});

export const preview = asyncHandler(async (req, res) => {
    res.json({ success: true, ...await checkout(supabase, razorpay, req.user.id, req.body, false) });
});

export const createOrder = asyncHandler(async (req, res) => {
    res.json({ success: true, ...await checkout(supabase, razorpay, req.user.id, req.body, true) });
});

export const webhook = asyncHandler(async (req, res) => {
    if (!env.deployment.billingEnabled) throw new AppError(503, 'Billing disabled', 'BILLING_DISABLED');
    const secret = env.razorpayWebhookSecret;
    if (!secret) throw new AppError(503, 'Webhook disabled', 'WEBHOOK_DISABLED');
    const signature = req.get('x-razorpay-signature');
    if (!Buffer.isBuffer(req.body) || !/^[a-f0-9]{64}$/.test(signature) ||
        !crypto.timingSafeEqual(crypto.createHmac('sha256', secret).update(req.body).digest(), Buffer.from(signature, 'hex'))) {
        throw AppError.unauthorized('Invalid webhook signature');
    }
    let event;
    try {
        event = JSON.parse(req.body.toString('utf8'));
    } catch {
        throw AppError.badRequest('Invalid webhook body');
    }
    if (event?.event !== 'payment.captured') return res.sendStatus(204);
    const payment = event.payload?.payment?.entity;
    if (typeof payment?.order_id !== 'string' || typeof payment.id !== 'string' ||
        !/^order_[a-zA-Z0-9]+$/.test(payment.order_id) || !/^pay_[a-zA-Z0-9]+$/.test(payment?.id) ||
        payment.status !== 'captured' || payment.currency !== 'INR' || !Number.isSafeInteger(payment.amount)) {
        throw AppError.badRequest('Invalid capture event');
    }
    const result = await applyPayment(razorpay, supabase, null, payment.order_id, payment.id, payment);
    if (result.state) return res.status(202).json({ success: true, ...result });
    res.json({ success: true, applied: result.applied });
});

export const verifyPayment = asyncHandler(async (req, res) => {
    const {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature
    } = req.body ?? {};
    const userId = req.user.id;

    if (typeof razorpay_order_id !== 'string' || !/^order_[a-zA-Z0-9]+$/.test(razorpay_order_id) ||
        typeof razorpay_payment_id !== 'string' || !/^pay_[a-zA-Z0-9]+$/.test(razorpay_payment_id) ||
        typeof razorpay_signature !== 'string' || !/^[a-f0-9]{64}$/.test(razorpay_signature)) {
        throw AppError.badRequest('Missing payment verification fields');
    }

    const keySecret = (env.razorpayKeySecret || process.env.RAZORPAY_KEY_SECRET || '').trim();
    if (!keySecret) {
        throw new AppError(503, 'Razorpay verification is not configured', 'PAYMENT_NOT_CONFIGURED');
    }

    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSignature = crypto
        .createHmac('sha256', keySecret)
        .update(body.toString())
        .digest('hex');

    const expectedBuf = Buffer.from(expectedSignature, 'utf8');
    const actualBuf = Buffer.from(String(razorpay_signature), 'utf8');
    if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
        throw AppError.badRequest('Invalid signature');
    }

    const { planId, amount, applied } = await applyPayment(
        razorpay, supabase, userId, razorpay_order_id, razorpay_payment_id
    );
    if (!applied) return res.json({ success: true, message: 'Payment already processed', plan: req.user.plan });

    // Log activity
    await ActivityLogService.log(
        null, // No project ID for user-level action
        userId,
        'subscription.upgraded',
        `Upgraded to ${planId} plan`,
        'success',
        req.ip,
        {
            plan: planId,
            payment_id: razorpay_payment_id,
            order_id: razorpay_order_id
        }
    );

    // Send Payment Receipt Email
    if (req.user && req.user.email) {
        void EmailService.sendPaymentSuccessEmail(
            req.user.email,
            planId,
            amount, // Amount is already in currency unit (e.g., 299), not paise
            razorpay_payment_id,
            new Date().toLocaleDateString(),
            req.user.name || 'User'
        ).catch(() => console.warn('Payment email delivery failed'));
    }

    res.json({ success: true, message: 'Payment verified and plan updated', plan: planId });
});

export const getPaymentHistory = asyncHandler(async (req, res) => {
    const userId = req.user.id;

    // Fetch payments from payments table
    const { data: payments, error } = await supabase
        .from('payments')
        .select('id,provider_payment_id,created_at,amount,plan_id,status')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

    if (error) throw error;

    const history = payments.map(payment => ({
        id: payment.provider_payment_id || payment.id,
        date: payment.created_at,
        amount: payment.amount,
        plan: payment.plan_id,
        status: payment.status,
        description: `Subscription - ${payment.plan_id} Plan`
    }));

    res.json(history);
});

export const getReceipt = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const payment = await getReceiptPayment(razorpay, supabase, req.user.id, id);

    const user = {
        name: req.user.name,
        email: req.user.email
    };

    // Set headers for PDF download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=receipt_${id}.pdf`);

    await ReceiptService.generateReceipt(payment, user, res);
});

export const downgradePlan = asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const rawPlanId = String(req.body?.planId || '').trim().toLowerCase();

    if (rawPlanId !== 'nano' && rawPlanId !== 'free') {
        throw AppError.badRequest('Invalid plan for downgrade');
    }

    if (String(req.user?.plan || '').trim().toLowerCase() === 'nano') {
        return res.json({ success: true, message: 'Already on Nano plan', plan: 'nano' });
    }

    // Atomic conditional update so concurrent downgrade requests trigger side effects once.
    const { data: updated, error } = await supabase
        .from('users')
        .update({ plan: 'nano' })
        .eq('id', userId)
        .neq('plan', 'nano')
        .select('id')
        .maybeSingle();

    if (error) throw error;
    if (!updated) {
        return res.json({ success: true, message: 'Already on Nano plan', plan: 'nano' });
    }

    // Log activity
    await ActivityLogService.log(
        null,
        userId,
        'subscription.downgraded',
        'Downgraded to Nano plan',
        'warning',
        req.ip,
        {
            plan: 'nano'
        }
    );

    // Send Email
    if (req.user && req.user.email) {
        EmailService.sendPlanDowngradedEmail(
            req.user.email,
            'Nano',
            new Date().toLocaleDateString(),
            req.user.name || 'User'
        ).catch(() => console.error('[Payment] Downgrade notification failed'));
    }

    res.json({ success: true, message: 'Plan downgraded successfully', plan: 'nano' });
});

export const emailReceipt = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const payment = await getReceiptPayment(razorpay, supabase, req.user.id, id);

    const user = {
        name: req.user.name,
        email: req.user.email
    };

    const pdfBuffer = await ReceiptService.generatePDFBuffer(payment, user);

    if (!env.resendApiKey) throw new AppError(503, 'Email delivery is not configured', 'EMAIL_NOT_CONFIGURED');
    const delivery = await EmailService.sendReceiptEmail(
        user.email,
        pdfBuffer,
        id,
        user.name || 'User'
    );

    if (!delivery?.id) throw new AppError(502, 'Receipt delivery failed', 'EMAIL_DELIVERY_FAILED');
    res.json({ success: true, message: 'Receipt sent to email' });
});

export default { preview, webhook, getPlans, createOrder, verifyPayment, getPaymentHistory, getReceipt, downgradePlan, emailReceipt };
