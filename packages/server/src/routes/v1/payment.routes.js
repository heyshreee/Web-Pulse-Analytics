import express from 'express';
const router = express.Router();
import { claimOffer, myOffers } from './admin.routes.js';
import paymentController from '../../controllers/payment.controller.js';
import { limiter } from '../../middlewares/rateLimiter.js';
import authenticate from '../../middlewares/auth.js';

import { env } from '../../config/env.js';
import { fail } from '../../utils/ApiResponse.js';

router.use((req, res, next) => {
    const readOnly = ['GET', 'HEAD'].includes(req.method) && /^\/(history|plans)\/?$/i.test(req.path);
    const promotion = Object.keys(req.body || {}).some(key => /^(coupon|offer|promotion)(_?id|_?code)?$/i.test(key))
        || /^\/(coupons?|offers?|promos?|promotions?)(\/|$)/i.test(req.path);
    if (env.cloudMode && (readOnly || (env.deployment.billingEnabled &&
        (!promotion || env.deployment.promotionsEnabled)))) return next();
    return fail(res, 503, 'Billing is disabled', 'BILLING_DISABLED');
});

router.get('/plans', paymentController.getPlans);
router.get('/offers', limiter, authenticate, myOffers);
router.post('/offers/:id/claim', limiter, authenticate, claimOffer);
router.post('/promo/validate', limiter, authenticate, paymentController.preview);
router.post('/order', limiter, authenticate, paymentController.createOrder);
router.post('/verify', limiter, authenticate, paymentController.verifyPayment);
router.get('/history', authenticate, paymentController.getPaymentHistory);
router.get('/receipt/:id', authenticate, paymentController.getReceipt);
router.post('/downgrade', authenticate, paymentController.downgradePlan);
router.post('/receipt/:id/email', authenticate, paymentController.emailReceipt);

export default router;
