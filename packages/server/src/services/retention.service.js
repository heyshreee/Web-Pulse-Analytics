import supabase from '../config/supabase.js';
import { env } from '../config/env.js';

/**
 * Deletes expired raw analytics rows (page_views, events, sessions, visitors,
 * event deduplication records) using the project setting. Cloud applies the
 * owner ceiling. Community keeps raw rows until retention is configured.
 *
 * Never deletes active project configurations (`projects`, `project_origins`,
 * `project_settings`), daily rollups (`analytics_daily`), or monthly usage quotas (`usages`).
 */
export async function cleanupExpiredData({ now = new Date() } = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowIso = nowDate.toISOString();
  const enforcePlanCeiling = env.cloudMode;

  const { data, error } = await supabase.rpc('cleanup_expired_analytics_v2', {
    p_now: nowIso,
    p_enforce_plan_ceiling: enforcePlanCeiling,
  });
  if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Retention RPC unavailable', { cause: error });
  }
  return { source: 'rpc_v2', ...data };
}

export default { cleanupExpiredData };
