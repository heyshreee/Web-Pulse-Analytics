import supabase from '../config/supabase.js';
import AppError from '../errors/AppError.js';
import { COMMUNITY_ENTITLEMENTS, getPlanConfig, normalizePlanId } from '../config/plans.js';
import { env } from '../config/env.js';

export function isCommunityEdition(deploymentConfig = env.deployment) {
  return !deploymentConfig?.cloudMode;
}

/**
 * Resolves deployment-aware user entitlements without ever assigning
 * fake Enterprise plans to Community Edition installations.
 */
export function resolveEntitlementPolicy(user = null, deploymentConfig = env.deployment) {
  if (!deploymentConfig?.cloudMode) {
    return {
      edition: 'community',
      plan_id: null,
      name: COMMUNITY_ENTITLEMENTS.name,
      commercialLimits: false,
      limits: { ...COMMUNITY_ENTITLEMENTS.limits },
      features: { ...COMMUNITY_ENTITLEMENTS.features },
      access: { ...COMMUNITY_ENTITLEMENTS.access },
    };
  }

  const plan = normalizePlanId(user?.plan || 'nano');
  const cfg = getPlanConfig(plan);
  const limits = { ...cfg.limits };
  const overrides = user?.custom_limits;
  for (const key of Object.keys(limits)) {
    const value = overrides?.[key];
    const minimum = ['projects', 'monthly_events', 'origins_per_project', 'shared_reports_per_month'].includes(key) ? 0 : 1;
    const maximum = key === 'storage_limit_bytes' ? Number.MAX_SAFE_INTEGER : 2147483647;
    if (Number.isSafeInteger(value) && value >= minimum && value <= maximum) limits[key] = value;
  }
  const advanced = ['max', 'enterprise'].includes(plan);
  const features = {
    ...cfg.features,
    // Keep existing entitlement responses unchanged when the module is off.
    ...(process.env.WP_STATUS_ENABLED === 'true' ? { status_pages: false } : {}),
    organization_analytics: advanced,
    advanced_audit_logs: advanced,
    analyst_role: advanced,
    telegram: advanced || plan === 'pro',
    advanced_sharing: plan !== 'nano',
  };
  const access = { ...cfg.access };
  for (const [group, values] of Object.entries({ features, access })) {
    for (const key of Object.keys(values)) {
      const value = overrides?.[group]?.[key];
      if (typeof value === 'boolean') values[key] = value;
    }
  }
  // Surface flags have feature aliases in the public plan catalog.
  for (const [surface, feature] of [['v2_beta', 'v2_beta'], ['alpha', 'alpha_access']]) {
    if (typeof overrides?.access?.[surface] !== 'boolean' && typeof overrides?.features?.[feature] === 'boolean') {
      access[surface] = features[feature];
    }
    features[feature] = access[surface];
  }
  return {
    edition: 'cloud',
    plan_id: cfg.plan_id,
    name: cfg.name,
    commercialLimits: true,
    limits, features, access,
  };
}

export const policyFor = user => user?.entitlements ?? resolveEntitlementPolicy(user);

export async function loadOwnerPolicy(userId) {
  if (!env.cloudMode) return resolveEntitlementPolicy();
  const { data, error } = await supabase.from('users').select('plan, custom_limits').eq('id', userId).single();
  if (error || !data?.plan) throw new AppError(503, 'Cannot resolve account entitlements', 'ENTITLEMENTS_UNAVAILABLE');
  return resolveEntitlementPolicy(data);
}

export default {
  isCommunityEdition,
  resolveEntitlementPolicy,
};
