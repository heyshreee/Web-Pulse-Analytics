/**
 * Canonical WebPulse plan definitions derived from `@webpulse/constants`.
 *
 * Shared by the landing pricing teaser and /pricing so plan names, prices,
 * limits, and entitlements stay aligned with the backend and V1 Billing page.
 */
import {
  PLANS,
  LEGACY_PLAN_ALIASES,
  normalizePlanId,
  listPublicPlans,
} from '@webpulse/constants';

const countFormatter = new Intl.NumberFormat('en-US');
const inrFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

const PLAN_PRESENTATION = {
  nano: {
    description: 'For personal websites and testing.',
    leadIn: 'Included features',
    benefits: [
      'Core visitor analytics & page views',
      'Basic REST API access',
      'V1 Stable production dashboard',
    ],
    cta: 'Start for free',
    kind: 'secondary',
  },
  lite: {
    description: 'For individual developers.',
    leadIn: 'Everything in Nano, plus',
    benefits: [
      'Everything in Nano',
      'Globe Analyze & Advanced Filters',
      'CSV & PDF exports + 3 team seats',
    ],
    cta: 'Choose Lite',
    kind: 'secondary',
  },
  pro: {
    description: 'For growing projects.',
    leadIn: 'Everything in Lite, plus',
    benefits: [
      'Everything in Lite',
      'Live event logs & real-time refresh',
      'Full API access',
    ],
    cta: 'Choose Pro',
    kind: 'primary',
  },
  max: {
    description: 'For advanced users and teams.',
    leadIn: 'Everything in Pro, plus',
    benefits: [
      'Everything in Pro',
      'Organization analytics & Audit logs',
      'Alpha experimental access & Webhooks',
    ],
    cta: 'Choose Max',
    kind: 'secondary',
  },
  enterprise: {
    description: 'For companies requiring custom capacity, security and support.',
    leadIn: 'Everything in Max, plus',
    benefits: [
      'Negotiated event capacity & custom limits',
      'Advanced RBAC & dedicated SLA',
      'Configurable Alpha access',
    ],
    cta: 'Contact Sales',
    kind: 'secondary',
  },
};

function buildLimits(plan) {
  const isEnterprise = plan.id === 'enterprise';
  const limits = plan.limits;

  return [
    {
      label: 'Tracked events / month',
      value: isEnterprise ? 'Negotiated' : countFormatter.format(limits.monthlyViews),
    },
    {
      label: 'Projects',
      value: isEnterprise ? 'Custom' : String(limits.projectLimit),
    },
    {
      label: 'Allowed domains / project',
      value: isEnterprise ? 'Custom' : String(limits.allowedOriginsLimit),
    },
    ...(isEnterprise
      ? []
      : [
          {
            label: 'Team members / project',
            value: String(limits.teamMembersLimit),
          },
        ]),
    {
      label: 'Data retention',
      value: isEnterprise
        ? 'Custom'
        : plan.id === 'max'
          ? `Up to ${limits.retentionDays} days`
          : `${limits.retentionDays} days`,
    },
    {
      label: 'Dashboard refresh interval',
      value: isEnterprise
        ? `Dedicated (${limits.refreshRate}s)`
        : `${limits.refreshRate} seconds`,
    },
    ...(isEnterprise
      ? []
      : [
          {
            label: 'Shared reports / month',
            value:
              plan.id === 'max'
                ? `${limits.sharedReportsPerMonth} (up to ${limits.shareLinkExpiryDays}d)`
                : `${limits.sharedReportsPerMonth} (${limits.shareLinkExpiryDays}-day expiry)`,
          },
        ]),
  ];
}

export const plans = listPublicPlans().map((publicPlan) => {
  const presentation = PLAN_PRESENTATION[publicPlan.id] || {};
  const features = publicPlan.features
    .filter(feature => feature !== 'V2 Beta access')
    .map(feature => feature === 'V2 Beta & Alpha access' ? 'Alpha access' : feature);
  return {
    id: publicPlan.id,
    name: publicPlan.name,
    amount: publicPlan.price,
    amountUSD: publicPlan.price_usd,
    description: presentation.description || publicPlan.description,
    leadIn: presentation.leadIn || '',
    benefits: presentation.benefits || features.slice(0, 3),
    limits: buildLimits(publicPlan),
    features,
    cta: presentation.cta || publicPlan.buttonText,
    kind: presentation.kind || 'secondary',
  };
});

export const individualPlans = plans.filter((plan) => plan.id !== 'enterprise');
export const enterprisePlan = plans.find((plan) => plan.id === 'enterprise');

export const formatINR = (amount) => {
  if (amount === 'custom' || amount === undefined || amount === null || typeof amount !== 'number') {
    return 'Custom';
  }
  return `₹${inrFormatter.format(amount)}`;
};

export const getPlanById = (id) => {
  if (!id || typeof id !== 'string') return undefined;
  const trimmed = id.trim().toLowerCase();
  const known =
    Object.prototype.hasOwnProperty.call(PLANS, trimmed) ||
    Object.prototype.hasOwnProperty.call(LEGACY_PLAN_ALIASES, trimmed);
  if (!known) return undefined;
  const normalizedId = normalizePlanId(trimmed);
  return plans.find((plan) => plan.id === normalizedId);
};

export const cloudPlanRows = plans.map(plan => [
  plan.name,
  plan.id === 'enterprise' ? 'Custom' : formatINR(plan.amount),
  ...['Tracked events / month', 'Projects', 'Allowed domains / project'].map(
    label => plan.limits.find(limit => limit.label === label).value
  ),
]);
