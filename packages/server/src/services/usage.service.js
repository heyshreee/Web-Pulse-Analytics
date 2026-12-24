import { loadOwnerPolicy } from './entitlementPolicy.js';
import AppError from '../errors/AppError.js';
import supabase from '../config/supabase.js';
import { env } from '../config/env.js';
import NotificationService from './notification.service.js';
import ActivityLogService from './activity.service.js';
import {
  COMMUNITY_ENTITLEMENTS,
  PLAN_ALIASES,
  PLANS,
  getPlanConfig,
  getPlanLimits,
  normalizePlanId,
} from '../config/plans.js';

export { PLAN_ALIASES, PLANS, getPlanLimits, getPlanConfig, normalizePlanId };

const sentMonthlyAlerts = new Map();

function getUtcMonthKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

export function getNextUtcMonthResetDate(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  return new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0)).toISOString();
}

async function emitQuotaThresholdNotification(userId, totalViews, monthlyLimit, resetDate) {
  if (!userId || !monthlyLimit || monthlyLimit <= 0) return null;

  const monthKey = getUtcMonthKey();
  const pct = (totalViews / monthlyLimit) * 100;
  let level = null;
  let title = null;
  let message = null;
  let type = 'info';

  if (totalViews >= monthlyLimit) {
    level = '100';
    type = 'error';
    title = 'Usage Alert: Monthly Limit Reached';
    message = `You have reached 100% of your monthly tracking limit (${monthlyLimit.toLocaleString()} events). Additional billable events are paused until ${resetDate.slice(0, 10)} UTC. Upgrade your plan for higher capacity.`;
  } else if (pct >= 90) {
    level = '90';
    type = 'warning';
    title = 'Usage Warning: 90% Quota Used';
    message = `You have used ${totalViews.toLocaleString()} of ${monthlyLimit.toLocaleString()} monthly events (90%+). Upgrade soon to avoid tracking interruption.`;
  } else if (pct >= 80) {
    level = '80';
    type = 'info';
    title = 'Usage Notice: 80% Quota Used';
    message = `You have used ${totalViews.toLocaleString()} of ${monthlyLimit.toLocaleString()} monthly events (80%+). Quotas reset on ${resetDate.slice(0, 10)} UTC.`;
  }

  if (!level) return null;

  const dedupKey = `${userId}:${monthKey}:${level}`;
  if (sentMonthlyAlerts.has(dedupKey)) return level;
  sentMonthlyAlerts.set(dedupKey, true);

  await NotificationService.create(userId, title, message, type);
  return level;
}

async function monthlyViews(projects, currentMonth) {
  let totalViews = 0;
  if (projects && projects.length > 0) {
    const projectIds = projects.map((p) => p.id);
    const { data: usages, error: usageError } = await supabase
      .from('usages')
      // Both editions account events in views. Older tables have no count column.
      .select('views')
      .in('project_id', projectIds)
      .eq('month', currentMonth);

    if (usageError) throw new AppError(503, 'Monthly usage unavailable');
    if (usages) {
      totalViews = usages.reduce((acc, curr) => acc + Number(curr.views ?? 0), 0);
    }

    if (!usages?.length) {
      const monthStartIso = `${currentMonth}-01T00:00:00.000Z`;
      const { count: monthPageViewCount, error: countError } = await supabase
        .from('page_views')
        .select('*', { count: 'exact', head: true })
        .in('project_id', projectIds)
        .gte('created_at', monthStartIso);
      if (countError || monthPageViewCount == null) throw new AppError(503, 'Monthly usage unavailable');
      if (monthPageViewCount) {
        totalViews = monthPageViewCount;
      }
    }
  }

  return totalViews;
}

async function countSharedReports(userId, currentMonth) {
  // Count shared reports created during the current UTC billing month
  let shareReportCount = 0;
  try {
    const { count, error: srErr } = await supabase
      .from('shared_reports')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('month', currentMonth);

    if (!srErr && count !== null && count !== undefined) {
      shareReportCount = count;
    } else {
      const { count: legacyCount } = await supabase
        .from('projects')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .not('share_token', 'is', null);
      shareReportCount = legacyCount || 0;
    }
  } catch {
    shareReportCount = 0;
  }

  return shareReportCount;
}

// Reuse the authorized project list and the current policy. No storage writes or alerts.
export async function dashboardUsage(user, projects, cutoff) {
  const month = getUtcMonthKey(cutoff);
  const owned = Promise.resolve(projects).then(rows =>
    rows.filter(project => project.isOwner && project.user_id === user.id));
  const storage = table => supabase.from(table).select('id', { count: 'exact', head: true }).eq('user_id', user.id);
  const [totalViews, visitors, views, reports] = await Promise.all([
    owned.then(rows => monthlyViews(rows, month)), storage('visitors'), storage('page_views'), countSharedReports(user.id, month),
  ]);
  if (visitors.error || views.error || visitors.count == null || views.count == null) {
    throw new AppError(503, 'Storage usage unavailable');
  }
  return formatUsage(user.entitlements, await owned, cutoff, totalViews, visitors.count, views.count, reports);
}

/**
 * Calculate current usage, plan entitlements, and billing-cycle status for a user.
 */
export const calculateUsage = async (userId) => {
  const now = new Date();
  const currentMonth = getUtcMonthKey(now);
  const isCloud = env.cloudMode;

  const cfg = await loadOwnerPolicy(userId);
  const limits = cfg.limits;

  const { data: projects, error: projectsError } = await supabase
    .from('projects')
    .select('id')
    .eq('user_id', userId);

  if (projectsError) throw new AppError(503, 'Project usage unavailable');
  const totalViews = await monthlyViews(projects, currentMonth);

  const [{ count: visitorCount }, { count: viewCount }] = await Promise.all([
    supabase.from('visitors').select('*', { count: 'exact', head: true }).eq('user_id', userId),
    supabase.from('page_views').select('*', { count: 'exact', head: true }).eq('user_id', userId),
  ]);

  // Realistic metadata footprint (~2 KB per visitor/view row)
  const visitorStorage = (visitorCount || 0) * 2048;
  const viewStorage = (viewCount || 0) * 2048;
  const storageUsed = visitorStorage + viewStorage;

  // Non-blocking background sync of cached user storage columns (Cloud only)
  if (isCloud) {
    supabase
      .from('users')
      .update({
        storage_used: Math.round(storageUsed),
        storage_limit: Math.round(limits.storage_limit_bytes),
      })
      .eq('id', userId)
      .then(({ error }) => {
        if (error && !error.message?.includes('fetch failed') && error.code !== 'UND_ERR_CONNECT_TIMEOUT') {
          console.error('Failed to update storage stats in supabase:', error);
        }
      })
      .catch(() => {});
  }

  const shareReportCount = await countSharedReports(userId, currentMonth);
  return formatUsage(cfg, projects, now, totalViews, visitorCount, viewCount, shareReportCount);
};

function formatUsage(cfg, projects, now, totalViews, visitorCount, viewCount, shareReportCount) {
  const currentMonth = getUtcMonthKey(now);
  const resetDate = getNextUtcMonthResetDate(now);
  const isCloud = env.cloudMode;
  const plan = cfg.plan_id;
  const limits = cfg.limits;
  const visitorStorage = (visitorCount || 0) * 2048;
  const viewStorage = (viewCount || 0) * 2048;
  const storageUsed = visitorStorage + viewStorage;

  if (!isCloud) {
    return {
      edition: 'community',
      commercialLimits: false,
      totalViews,
      monthlyLimit: null,
      monthlyViews: null,
      usagePercent: null,
      quotaExceeded: false,
      billingMonth: currentMonth,
      resetDate,
      storageUsed,
      storageLimit: null,
      storageBreakdown: {
        visitors: visitorStorage,
        pageViews: viewStorage,
      },
      plan: null,
      projectLimit: null,
      liveLogs: true,
      emailIntegrity: true,
      allowedOriginsLimit: null,
      teamMembersLimit: null,
      retentionDays: null,
      refreshRate: COMMUNITY_ENTITLEMENTS.limits.dashboard_refresh_seconds,
      apiRequestsPerMinute: env.communityApiRpm,
      ingestionEventsPerSecond: env.communityIngestionEps,
      ingestionBurst: env.communityIngestionBurst,
      share_report: {
        used: shareReportCount,
        limit: null,
        remaining: null,
        expiryDays: COMMUNITY_ENTITLEMENTS.limits.share_link_expiry_days,
      },
      limits: { ...COMMUNITY_ENTITLEMENTS.limits },
      features: { ...COMMUNITY_ENTITLEMENTS.features },
      access: { ...COMMUNITY_ENTITLEMENTS.access },
      projectCount: projects?.length || 0,
    };
  }

  const shareLimit = limits.shared_reports_per_month || 0;
  const usagePercent =
    limits.monthly_events > 0
      ? Math.min(100, Math.round((totalViews / limits.monthly_events) * 1000) / 10)
      : 0;

  return {
    edition: 'cloud',
    commercialLimits: true,
    totalViews,
    monthlyLimit: limits.monthly_events,
    monthlyViews: limits.monthly_events,
    usagePercent,
    quotaExceeded: totalViews >= limits.monthly_events,
    billingMonth: currentMonth,
    resetDate,
    storageUsed,
    storageLimit: limits.storage_limit_bytes,
    storageBreakdown: {
      visitors: visitorStorage,
      pageViews: viewStorage,
    },
    plan,
    projectLimit: limits.projects,
    liveLogs: cfg.features.live_visitor_logs,
    emailIntegrity: cfg.features.email_integrity,
    allowedOriginsLimit: limits.origins_per_project,
    teamMembersLimit: limits.team_members,
    retentionDays: limits.retention_days,
    refreshRate: limits.dashboard_refresh_seconds,
    apiRequestsPerMinute: limits.api_requests_per_minute,
    ingestionEventsPerSecond: limits.ingestion_events_per_second,
    ingestionBurst: limits.ingestion_burst,
    share_report: {
      used: shareReportCount,
      limit: shareLimit,
      remaining: Math.max(0, shareLimit - shareReportCount),
      expiryDays: limits.share_link_expiry_days,
    },
    limits: { ...cfg.limits },
    features: { ...cfg.features },
    access: { ...cfg.access },
    projectCount: projects?.length || 0,
  };
};

/**
 * Calculate storage and stats for a specific project
 */
export const calculateProjectUsage = async (projectId) => {
  const [{ count: visitorCount }, { count: viewCount }] = await Promise.all([
    supabase.from('visitors').select('*', { count: 'exact', head: true }).eq('project_id', projectId),
    supabase.from('page_views').select('*', { count: 'exact', head: true }).eq('project_id', projectId),
  ]);

  const visitorStorage = (visitorCount || 0) * 2048;
  const viewStorage = (viewCount || 0) * 2048;
  const storageUsed = visitorStorage + viewStorage;

  const { data: sessions } = await supabase
    .from('visitors')
    .select('session_id')
    .eq('project_id', projectId);

  const uniqueSessions = new Set(sessions?.map((s) => s.session_id)).size;

  return {
    storageUsed,
    storageBreakdown: {
      visitors: visitorStorage,
      pageViews: viewStorage,
    },
    visitorCount: visitorCount || 0,
    viewCount: viewCount || 0,
    sessionCount: uniqueSessions,
  };
};

/**
 * Atomically checks and consumes 1 billable event from the owner's monthly quota.
 * Duplicate eventIds return `{ allowed: true, duplicate: true }` without consuming quota.
 */
export const consumeEventQuota = async (userId, projectId, eventId = null, ownerPolicy = null, hit = null) => {
  const now = new Date();
  const currentMonth = getUtcMonthKey(now);
  const resetDate = getNextUtcMonthResetDate(now);
  const isCloud = env.cloudMode;
  const cleanEventId = eventId ? String(eventId).trim().slice(0, 128) : null;

  const policy = ownerPolicy ?? await loadOwnerPolicy(userId);
  const plan = policy.plan_id;
  const monthlyLimit = policy.limits.monthly_events;
  let result;
  try {
    const { data, error } = await supabase.rpc(hit ? 'record_analytics_hit' : 'consume_monthly_event_quota_v2', {
      ...(hit ? { p_hit: hit } : {}),
      p_user_id: userId, p_project_id: projectId, p_month: currentMonth,
      p_limit: monthlyLimit, p_event_id: cleanEventId, p_enforce_limit: isCloud,
    });
    if (error || typeof data?.allowed !== 'boolean' || typeof data.duplicate !== 'boolean' ||
        (hit && data.allowed && !data.duplicate && !data.visitor?.id) || !Number.isSafeInteger(data.current_total) || (!isCloud && !data.allowed)) throw new Error();
    result = data;
  } catch {
    throw new AppError(503, 'Event accounting unavailable', 'QUOTA_UNAVAILABLE');
  }
  const total = result.current_total;
  if (isCloud) await emitQuotaThresholdNotification(userId, total, result.limit ?? monthlyLimit, resetDate);
  return {
    ...(hit ? { visitor: result.visitor, isNewSession: result.new_session } : {}),
    allowed: result.allowed, duplicate: result.duplicate, currentTotal: total, monthlyLimit, plan, resetDate,
    reason: result.allowed ? null : `Monthly event limit reached on ${plan} plan (${total.toLocaleString()}/${monthlyLimit.toLocaleString()}). Upgrade to continue tracking.`,
  };
};

/**
 * Check if a user can perform an action (create_project, share_report, track).
 */
export const checkLimit = async (userId, type = 'track') => {
  const usage = await calculateUsage(userId);

  if (!env.cloudMode) {
    return {
      canTrack: true,
      reason: null,
      usage,
    };
  }

  if (type === 'create_project') {
    const { count } = await supabase
      .from('projects')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);

    const projectsOk = (count || 0) < usage.projectLimit;

    if (!projectsOk) {
      await NotificationService.create(
        userId,
        'Plan Limit Reached',
        `You have reached the maximum number of projects (${usage.projectLimit}) for your ${usage.plan} plan. Upgrade to create more.`,
        'warning'
      );

      const { data: projects } = await supabase
        .from('projects')
        .select('id')
        .eq('user_id', userId)
        .limit(1);

      if (projects && projects.length > 0) {
        await ActivityLogService.log(
          projects[0].id,
          userId,
          'Plan Limit Reached',
          `Project creation blocked: ${usage.plan} plan limit of ${usage.projectLimit} project(s) reached`,
          'warning',
          null,
          {
            event_type: 'system.limit',
            plan: usage.plan,
          }
        );
      }
    }

    return {
      canTrack: projectsOk,
      reason: !projectsOk
        ? `Project limit reached (${count || 0}/${usage.projectLimit} on ${usage.plan} plan). Upgrade your plan to create more projects.`
        : null,
      usage,
    };
  }

  if (type === 'share_report') {
    const limit = usage.share_report.limit || 0;
    const used = usage.share_report.used || 0;
    const shareReportOk = used < limit;

    if (!shareReportOk) {
      const reason =
        limit === 0
          ? 'Your current plan does not include public share reports. Upgrade to a paid plan to share.'
          : `You have reached the monthly allowance of ${limit} shared report(s) on your ${usage.plan} plan. Upgrade to share more.`;
      await NotificationService.create(userId, 'Plan Limit Reached', reason, 'warning');
    }

    return {
      canTrack: shareReportOk,
      reason: !shareReportOk
        ? limit === 0
          ? 'Share reports are not included in your current plan. Upgrade to a paid plan.'
          : `Monthly shared report limit reached (${used}/${limit}). Upgrade your plan to share more.`
        : null,
      usage,
    };
  }

  const viewsOk = usage.totalViews < usage.monthlyLimit;
  await emitQuotaThresholdNotification(userId, usage.totalViews, usage.monthlyLimit, usage.resetDate);

  if (!viewsOk) {
    return {
      canTrack: false,
      reason: `Monthly event limit reached on ${usage.plan} plan (${usage.totalViews.toLocaleString()}/${usage.monthlyLimit.toLocaleString()}). Resets on ${usage.resetDate.slice(0, 10)} UTC.`,
      usage,
    };
  }

  return {
    canTrack: true,
    reason: null,
    usage,
  };
};

export const __resetAlertCacheForTests = () => {
  sentMonthlyAlerts.clear();
};

export default {
  PLAN_ALIASES,
  PLANS,
  normalizePlanId,
  getPlanConfig,
  getPlanLimits,
  calculateUsage,
  calculateProjectUsage,
  consumeEventQuota,
  checkLimit,
  getNextUtcMonthResetDate,
};
