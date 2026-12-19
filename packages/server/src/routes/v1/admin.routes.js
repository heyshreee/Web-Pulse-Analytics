import { Router } from 'express';
import { env } from '../../config/env.js';
import { getPlanLimits } from '../../config/plans.js';
import db from '../../config/supabase.js';
import AppError from '../../errors/AppError.js';
import authenticate from '../../middlewares/auth.js';
import { limiter } from '../../middlewares/rateLimiter.js';
import { isUuid } from '../../utils/uuid.js';
import asyncHandler from '../../utils/asyncHandler.js';

const router = Router();
const paid = ['lite', 'pro', 'max'];
const offerColumns = 'id,plan_id,offer_type,discount_type,discount_value,expires_at,status';
const quotas = ['projects', 'monthly_events', 'origins_per_project', 'team_members', 'retention_days'];
function check(condition) {
  if (!condition) throw AppError.badRequest('Invalid promotion or account settings');
}
function positive(n) {
  return Number.isInteger(n) && n > 0 && n <= 2147483647;
}
function date(value) {
  if (value == null) return null;
  check(typeof value === 'string' && Number.isFinite(Date.parse(value)));
  return new Date(value).toISOString();
}
function discount(input, plans) {
  const { discountType, discountValue } = input;
  check(
    ['percentage', 'fixed_inr'].includes(discountType) &&
      Number.isFinite(discountValue) &&
      discountValue > 0 &&
      Number(discountValue.toFixed(2)) === discountValue,
  );
  for (const plan of plans) {
    const gross = getPlanLimits(plan).amount;
    const paise = Math.round(discountValue * (discountType === 'percentage' ? gross : 100));
    check(paise >= 1 && gross * 100 - paise >= 100);
  }
  return { discountType, discountValue };
}
function mutation(action, parse) {
  return asyncHandler(async (req, res) => {
    if (req.params.id !== undefined) check(isUuid(req.params.id));
    const body = req.body ?? {};
    check(typeof body === 'object' && !Array.isArray(body));
    const input = parse(body);
    const { data, error } = await db.rpc('manage_promotion', {
      p_actor: req.user.id,
      p_action: action,
      p_id: req.params.id ?? input.userId ?? null,
      p_data: input,
    });
    if (error?.message === 'Admin required') throw AppError.forbidden('Administrator required');
    if (error?.code === '23505') throw AppError.conflict('Code already exists');
    if (['P0001', '23503'].includes(error?.code)) throw AppError.conflict('Account or promotion unavailable');
    if (error || !data) throw new AppError(503, 'Unable to save changes');
    res.json({ success: true, id: data });
  });
}
export const claimOffer = mutation('claim', () => ({}));
export const myOffers = asyncHandler(async (req, res) => {
  const { data, error } = await db
    .from('admin_offers')
    .select(offerColumns)
    .eq('user_id', req.user.id)
    .eq('status', 'active')
    .order('created_at', { ascending: false });
  if (error) throw new AppError(503, 'Unable to load offers');
  res.json(data.filter((o) => !o.expires_at || Date.parse(o.expires_at) > Date.now()));
});
router.use(limiter, authenticate, (req, res, next) => {
  if (!env.cloudMode || req.user.platformAdmin !== true) throw AppError.forbidden('Platform administrator required');
  if (!env.deployment.billingEnabled || (!req.path.startsWith('/users/') && !env.deployment.promotionsEnabled))
    throw new AppError(503, 'Billing disabled', 'BILLING_DISABLED');
  next();
});
for (const [path, table, columns] of [
  [
    '/coupons',
    'coupons',
    'id,code,discount_type,discount_value,applicable_plans,max_redemptions,per_user_limit,redemption_count,starts_at,expires_at,is_active',
  ],
  ['/offers', 'admin_offers', offerColumns + ',user_id'],
]) {
  router.get(
    path,
    asyncHandler(async (req, res) => {
      const { data, error } = await db
        .from(table)
        .select(columns)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw new AppError(503, 'Unable to load promotions');
      res.json(data);
    }),
  );
}
router.post(
  '/coupons',
  mutation('coupon.create', (body) => {
    const { code, plans = paid, maxRedemptions = null, perUserLimit = 1 } = body;
    check(typeof code === 'string' && /^[a-z0-9_-]{1,64}$/i.test(code.trim()));
    check(Array.isArray(plans) && plans.length && plans.length <= 3 && plans.every((p) => paid.includes(p)));
    check((maxRedemptions === null || positive(maxRedemptions)) && positive(perUserLimit));
    const startsAt = date(body.startsAt),
      expiresAt = date(body.expiresAt);
    check(!expiresAt || Date.parse(expiresAt) > Math.max(Date.now(), startsAt ? Date.parse(startsAt) : 0));
    return {
      code: code.trim().toUpperCase(),
      plans,
      maxRedemptions,
      perUserLimit,
      startsAt,
      expiresAt,
      ...discount(body, plans),
    };
  }),
);
router.patch(
  '/coupons/:id',
  mutation('coupon.toggle', ({ active }) => {
    check(typeof active === 'boolean');
    return { active };
  }),
);
router.post(
  '/offers',
  mutation('offer.create', (body) => {
    const { userId, planId, offerType } = body;
    check(
      isUuid(userId) && paid.includes(planId) && ['plan_discount', 'complimentary_upgrade'].includes(offerType),
    );
    const expiresAt = date(body.expiresAt);
    check(!expiresAt || Date.parse(expiresAt) > Date.now());
    return {
      userId,
      planId,
      offerType,
      expiresAt,
      ...(offerType === 'plan_discount' ? discount(body, [planId]) : {}),
    };
  }),
);
router.delete(
  '/offers/:id',
  mutation('offer.revoke', () => ({})),
);
router.patch(
  '/users/:id/limits',
  mutation('limits.update', (body) => {
    check(
      Object.keys(body).length > 0 &&
        Object.entries(body).every(
          ([key, value]) =>
            quotas.includes(key) &&
            (value === null || positive(value) || (value === 0 && quotas.slice(0, 3).includes(key))),
        ),
    );
    return body;
  }),
);
export default router;
