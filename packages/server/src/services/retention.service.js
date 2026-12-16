import supabase from '../config/supabase.js';
import { getPlanConfig, normalizePlanId } from '../config/plans.js';

/**
 * Deletes expired raw analytics rows (page_views, events, sessions, visitors,
 * event deduplication records) using UTC timestamps strictly according to each
 * project owner's plan retention ceiling (e.g., 7 days for Nano).
 *
 * Never deletes active project configurations (`projects`, `project_origins`,
 * `project_settings`), daily rollups (`analytics_daily`), or monthly usage quotas (`usages`).
 */
export async function cleanupExpiredData({ now = new Date() } = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowIso = nowDate.toISOString();

  // Prefer single transactional database RPC when available
  try {
    const { data, error } = await supabase.rpc('cleanup_expired_analytics', {
      p_now: nowIso,
    });
    if (!error && data) {
      const row = Array.isArray(data) ? data[0] : data;
      return { source: 'rpc', ...(row || {}) };
    }
  } catch {
    // Fall back to query-driven UTC cleanup
  }

  const { data: projects, error: projErr } = await supabase
    .from('projects')
    .select('id, user_id, owner_id');

  if (projErr || !Array.isArray(projects)) {
    throw new Error('Unable to read projects for retention');
  }

  let pageViewsDeleted = 0;
  let eventsDeleted = 0;
  let sessionsDeleted = 0;
  let visitorsDeleted = 0;
  let dedupDeleted = 0;

  for (const project of projects) {
    const ownerId = project.owner_id || project.user_id;
    if (!ownerId) throw new Error('Cannot verify retention owner');
    const { data: owner, error: ownerError } = await supabase
      .from('users')
      .select('plan')
      .eq('id', ownerId)
      .maybeSingle();
    if (ownerError || !owner?.plan) throw new Error('Cannot verify retention plan');
    const plan = normalizePlanId(owner.plan);

    const planRetention = getPlanConfig(plan).limits.retention_days;
    const { data: settings, error: settingsError } = await supabase
      .from('project_settings')
      .select('retention_days')
      .eq('project_id', project.id)
      .maybeSingle();

    if (settingsError) throw new Error('Cannot read retention settings');
    const effectiveDays = Math.max(
      1,
      Math.min(
        Number(settings?.retention_days || planRetention),
        Number(planRetention)
      )
    );

    const cutoffIso = new Date(nowDate.getTime() - effectiveDays * 24 * 60 * 60 * 1000).toISOString();

    const { data: delViews, error: delViewsError } = await supabase
      .from('page_views')
      .delete()
      .eq('project_id', project.id)
      .lt('created_at', cutoffIso)
      .select('id');
    if (delViewsError) throw new Error('Retention deletion failed');
    pageViewsDeleted += delViews?.length || 0;

    const { data: delEvents, error: delEventsError } = await supabase
      .from('events')
      .delete()
      .eq('project_id', project.id)
      .lt('occurred_at', cutoffIso)
      .select('id');
    if (delEventsError) throw new Error('Retention deletion failed');
    eventsDeleted += delEvents?.length || 0;

    const { data: delSessions, error: delSessionsError } = await supabase
      .from('sessions')
      .delete()
      .eq('project_id', project.id)
      .lt('last_activity_at', cutoffIso)
      .select('id');
    if (delSessionsError) throw new Error('Retention deletion failed');
    sessionsDeleted += delSessions?.length || 0;

    const { data: delVisitors, error: delVisitorsError } = await supabase
      .from('visitors')
      .delete()
      .eq('project_id', project.id)
      .lt('last_seen_at', cutoffIso)
      .select('id');
    if (delVisitorsError) throw new Error('Retention deletion failed');
    visitorsDeleted += delVisitors?.length || 0;

    const { data: delDedup, error: delDedupError } = await supabase
      .from('ingested_events')
      .delete()
      .eq('project_id', project.id)
      .lt('created_at', cutoffIso)
      .select('id');
    if (delDedupError) throw new Error('Retention deletion failed');
    dedupDeleted += delDedup?.length || 0;
  }

  return {
    source: 'fallback',
    projectsProcessed: projects.length,
    pageViewsDeleted,
    eventsDeleted,
    sessionsDeleted,
    visitorsDeleted,
    dedupDeleted,
    executedAt: nowIso,
  };
}

export default { cleanupExpiredData };
