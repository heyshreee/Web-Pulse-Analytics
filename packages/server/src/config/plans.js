/**
 * Centralized subscription plan, quota, feature-entitlement, and surface-access
 * definitions for WebPulse Analytics — sourced from `@webpulse/constants`.
 */
import {
  LEGACY_PLAN_ALIASES,
  PLAN_ALIASES,
  PLAN_ORDER,
  PLANS,
  COMMUNITY_ENTITLEMENTS,
  getPlanConfig,
  getPlanLimits,
  hasFeature,
  hasSurfaceAccess,
  listPublicPlans,
  normalizePlanId,
} from '@webpulse/constants';

export {
  LEGACY_PLAN_ALIASES,
  PLAN_ALIASES,
  PLAN_ORDER,
  PLANS,
  COMMUNITY_ENTITLEMENTS,
  getPlanConfig,
  getPlanLimits,
  hasFeature,
  hasSurfaceAccess,
  listPublicPlans,
  normalizePlanId,
};

export default {
  PLAN_ALIASES,
  PLANS,
  COMMUNITY_ENTITLEMENTS,
  PLAN_ORDER,
  normalizePlanId,
  getPlanConfig,
  getPlanLimits,
  hasFeature,
  hasSurfaceAccess,
  listPublicPlans,
};
