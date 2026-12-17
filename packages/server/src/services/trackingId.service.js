import { MAX_LEGACY_TRACKING_IDS } from '@webpulse/constants';
import { isSafeApiKey, isValidTrackingId } from '@webpulse/utilities';
import supabase from '../config/supabase.js';
import AppError from '../errors/AppError.js';
import ActivityLogService from './activity.service.js';
import { logAction } from './audit.service.js';
import { generateTrackingId, isUuid } from '../utils/uuid.js';
import { getClientIp } from '../utils/ip.js';

const CACHE_TTL_MS = 30 * 1000;
const trackingIdCache = new Map();

function isMissingRegistryError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    msg.includes('project_tracking_ids') && msg.includes('does not exist') ||
    msg.includes('could not find the function')
  );
}

export function invalidateTrackingIdCache(projectId = null) {
  if (!projectId) {
    trackingIdCache.clear();
    return;
  }
  for (const [key, entry] of trackingIdCache.entries()) {
    if (entry?.project?.id === projectId || entry?.alias?.project_id === projectId) {
      trackingIdCache.delete(key);
    }
  }
}

export function computeMigrationStatus({ primary, legacyIds = [], revokedIds = [] }) {
  const activeLegacy = legacyIds.filter((item) => item.status === 'legacy');
  const hasRevoked = revokedIds.length > 0;

  if (activeLegacy.length === 0) {
    return hasRevoked ? 'previous_id_revoked' : 'primary_only';
  }

  const primaryHasEvents = Boolean(primary?.last_event_at);
  const primaryCreatedMs = primary?.created_at ? new Date(primary.created_at).getTime() : 0;
  const legacyHasEventsSinceRegen = activeLegacy.some((item) => {
    if (!item.last_event_at) return false;
    const evtMs = new Date(item.last_event_at).getTime();
    return !Number.isNaN(evtMs) && evtMs >= primaryCreatedMs;
  });
  const anyLegacyHasEvents = activeLegacy.some((item) => Boolean(item.last_event_at));

  if (primaryHasEvents && (legacyHasEventsSinceRegen || anyLegacyHasEvents)) {
    return 'both_ids_receiving_traffic';
  }
  if (primaryHasEvents) {
    return 'new_id_detected';
  }
  if (anyLegacyHasEvents) {
    return 'waiting_for_new_events';
  }
  return 'legacy_active';
}

/**
 * Resolves a project by primary or legacy tracking ID (or UUID), explicitly
 * rejecting revoked tracking IDs.
 */
export async function resolveProjectByTrackingId(
  rawTrackingId,
  selectFields = 'id, name, user_id, owner_id, tracking_id, allowed_origins, is_active'
) {
  const trackingId = typeof rawTrackingId === 'string' ? rawTrackingId.trim() : '';
  if (!trackingId || !isSafeApiKey(trackingId) || !isValidTrackingId(trackingId, { allowAuto: false })) {
    return { project: null, alias: null, revoked: false, isLegacy: false };
  }

  const cacheKey = `${trackingId}::${selectFields}`;
  const cached = trackingIdCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return cached;
  }

  let aliasRow = null;
  let registryAvailable = true;

  try {
    const { data, error } = await supabase
      .from('project_tracking_ids')
      .select('id, project_id, tracking_id, status, is_primary, created_at, last_event_at, revoked_at')
      .eq('tracking_id', trackingId)
      .maybeSingle();

    if (error) {
      if (isMissingRegistryError(error)) {
        registryAvailable = false;
      }
    } else {
      aliasRow = data || null;
    }
  } catch {
    registryAvailable = false;
  }

  if (registryAvailable && aliasRow) {
    if (aliasRow.status === 'revoked') {
      const result = { project: null, alias: aliasRow, revoked: true, isLegacy: false, cachedAt: Date.now() };
      trackingIdCache.set(cacheKey, result);
      return result;
    }

    const { data: project, error: projError } = await supabase
      .from('projects')
      .select(selectFields)
      .eq('id', aliasRow.project_id)
      .maybeSingle();

    if (projError || !project) {
      return { project: null, alias: aliasRow, revoked: false, isLegacy: false };
    }

    const result = {
      project,
      alias: aliasRow,
      revoked: false,
      isLegacy: aliasRow.status === 'legacy' || project.tracking_id !== trackingId,
      cachedAt: Date.now(),
    };
    trackingIdCache.set(cacheKey, result);
    return result;
  }

  // Fallback for pre-migration / legacy / UUID lookup
  const projectQuery = supabase.from('projects').select(selectFields);
  const { data: project } = isUuid(trackingId)
    ? await projectQuery.or(`tracking_id.eq.${trackingId},id.eq.${trackingId}`).maybeSingle()
    : await projectQuery.eq('tracking_id', trackingId).maybeSingle();

  if (!project) {
    return { project: null, alias: null, revoked: false, isLegacy: false };
  }

  const result = {
    project,
    alias: null,
    revoked: false,
    isLegacy: project.tracking_id !== trackingId,
    cachedAt: Date.now(),
  };
  trackingIdCache.set(cacheKey, result);
  return result;
}

export async function registerInitialTrackingId({ projectId, trackingId, userId }) {
  try {
    await supabase.from('project_tracking_ids').insert({
      project_id: projectId,
      tracking_id: trackingId,
      status: 'active',
      is_primary: true,
      created_by: userId || null,
    });
  } catch {
    // Non-fatal on pre-migration or mocked DBs
  }
}

export async function recordTrackingIdEvent(projectId, trackingId, atIso = new Date().toISOString()) {
  if (!projectId || !trackingId || !isSafeApiKey(trackingId)) return;
  try {
    await supabase
      .from('project_tracking_ids')
      .update({ last_event_at: atIso })
      .eq('project_id', projectId)
      .eq('tracking_id', trackingId)
      .in('status', ['active', 'legacy']);
  } catch {
    // Best-effort telemetry timestamp update
  }
}

export async function getTrackingIdManagementState(project) {
  let rows = [];
  let registryAvailable = true;

  try {
    const { data, error } = await supabase
      .from('project_tracking_ids')
      .select('id, project_id, tracking_id, status, is_primary, created_at, last_event_at, revoked_at')
      .eq('project_id', project.id)
      .order('is_primary', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingRegistryError(error)) {
        registryAvailable = false;
      } else {
        throw error;
      }
    } else if (Array.isArray(data)) {
      rows = data;
    }
  } catch (err) {
    if (isMissingRegistryError(err)) {
      registryAvailable = false;
    } else {
      throw err;
    }
  }

  let primary = rows.find((r) => r.status === 'active' && r.is_primary)
    || rows.find((r) => r.tracking_id === project.tracking_id && r.status !== 'revoked');

  if (!primary) {
    primary = {
      id: `primary-${project.id}`,
      project_id: project.id,
      tracking_id: project.tracking_id,
      status: 'active',
      is_primary: true,
      created_at: project.created_at || null,
      last_event_at: null,
      revoked_at: null,
    };
  }

  const legacyIds = rows.filter((r) => r.status === 'legacy');
  const revokedIds = rows.filter((r) => r.status === 'revoked');
  const migrationStatus = computeMigrationStatus({ primary, legacyIds, revokedIds });

  return {
    registryAvailable,
    primary,
    legacyIds,
    revokedIds,
    activeLegacyCount: legacyIds.length,
    maxLegacyAliases: MAX_LEGACY_TRACKING_IDS,
    canRegenerate: legacyIds.length < MAX_LEGACY_TRACKING_IDS,
    migrationStatus,
  };
}

function mapRpcError(error) {
  const msg = String(error?.message || '').toUpperCase();
  if (msg.includes('LEGACY_LIMIT_REACHED')) {
    return AppError.conflict(
      `Maximum of ${MAX_LEGACY_TRACKING_IDS} active legacy tracking IDs reached. Revoke an unused legacy ID before regenerating.`,
      'LEGACY_LIMIT_REACHED'
    );
  }
  if (msg.includes('CANNOT_REVOKE_PRIMARY')) {
    return AppError.badRequest('Cannot revoke the current primary tracking ID.', 'CANNOT_REVOKE_PRIMARY');
  }
  if (msg.includes('TRACKING_ID_NOT_FOUND')) {
    return AppError.notFound('Tracking ID not found for this project', 'TRACKING_ID_NOT_FOUND');
  }
  if (msg.includes('TRACKING_ID_ALREADY_REVOKED')) {
    return AppError.conflict('This tracking ID has already been revoked', 'TRACKING_ID_ALREADY_REVOKED');
  }
  if (msg.includes('PROJECT_NOT_FOUND')) {
    return AppError.notFound('Project not found', 'PROJECT_NOT_FOUND');
  }
  return null;
}

export async function regenerateProjectTrackingId({ project, userId, req = null }) {
  const newTrackingId = generateTrackingId();
  let previousTrackingId = project.tracking_id;

  const { error: rpcError } = await supabase.rpc('regenerate_project_tracking_id', {
    p_project_id: project.id,
    p_new_tracking_id: newTrackingId,
    p_actor_id: userId,
    p_max_legacy: MAX_LEGACY_TRACKING_IDS,
  });

  if (rpcError) {
    const mapped = mapRpcError(rpcError);
    if (mapped) throw mapped;

    if (!isMissingRegistryError(rpcError)) {
      throw rpcError;
    }

    // Guarded fallback if RPC is unavailable in a local/mocked DB
    const state = await getTrackingIdManagementState(project);
    if (state.activeLegacyCount >= MAX_LEGACY_TRACKING_IDS) {
      throw AppError.conflict(
        `Maximum of ${MAX_LEGACY_TRACKING_IDS} active legacy tracking IDs reached. Revoke an unused legacy ID before regenerating.`,
        'LEGACY_LIMIT_REACHED'
      );
    }

    if (previousTrackingId) {
      await supabase
        .from('project_tracking_ids')
        .upsert(
          {
            project_id: project.id,
            tracking_id: previousTrackingId,
            status: 'legacy',
            is_primary: false,
            created_by: userId,
          },
          { onConflict: 'tracking_id' }
        );
    }

    await supabase
      .from('project_tracking_ids')
      .insert({
        project_id: project.id,
        tracking_id: newTrackingId,
        status: 'active',
        is_primary: true,
        created_by: userId,
      });

    const { error: updateErr } = await supabase
      .from('projects')
      .update({ tracking_id: newTrackingId })
      .eq('id', project.id);
    if (updateErr) throw updateErr;
  }

  invalidateTrackingIdCache(project.id);

  await Promise.allSettled([
    logAction(userId, 'tracking_id.regenerated', 'project', project.id, {
      previous_tracking_id_prefix: previousTrackingId ? `${previousTrackingId.slice(0, 10)}...` : null,
      new_tracking_id_prefix: `${newTrackingId.slice(0, 10)}...`,
    }, req),
    ActivityLogService.log(
      project.id,
      userId,
      'tracking_id.regenerated',
      `Regenerated primary tracking ID for ${project.name} (previous ID preserved as active legacy alias)`,
      'success',
      req ? getClientIp(req) : null
    ),
  ]);

  const updatedProject = { ...project, tracking_id: newTrackingId };
  const state = await getTrackingIdManagementState(updatedProject);
  return {
    trackingId: newTrackingId,
    previousTrackingId,
    state,
  };
}

export async function revokeLegacyTrackingId({ project, trackingId, userId, req = null }) {
  const normalizedId = typeof trackingId === 'string' ? trackingId.trim() : '';
  if (!normalizedId || !isSafeApiKey(normalizedId) || !isValidTrackingId(normalizedId, { allowAuto: false })) {
    throw AppError.badRequest('Invalid tracking ID format', 'INVALID_TRACKING_ID');
  }

  if (normalizedId === project.tracking_id) {
    throw AppError.badRequest('Cannot revoke the current primary tracking ID.', 'CANNOT_REVOKE_PRIMARY');
  }

  const { error: rpcError } = await supabase.rpc('revoke_project_tracking_id', {
    p_project_id: project.id,
    p_tracking_id: normalizedId,
    p_actor_id: userId,
  });

  if (rpcError) {
    const mapped = mapRpcError(rpcError);
    if (mapped) throw mapped;

    if (!isMissingRegistryError(rpcError)) {
      throw rpcError;
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('project_tracking_ids')
      .select('id, status')
      .eq('project_id', project.id)
      .eq('tracking_id', normalizedId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      throw AppError.notFound('Tracking ID not found for this project', 'TRACKING_ID_NOT_FOUND');
    }
    if (existing.status === 'revoked') {
      throw AppError.conflict('This tracking ID has already been revoked', 'TRACKING_ID_ALREADY_REVOKED');
    }

    const { error: revErr } = await supabase
      .from('project_tracking_ids')
      .update({
        status: 'revoked',
        is_primary: false,
        revoked_at: new Date().toISOString(),
        revoked_by: userId,
      })
      .eq('id', existing.id);

    if (revErr) throw revErr;
  }

  invalidateTrackingIdCache(project.id);

  await Promise.allSettled([
    logAction(userId, 'tracking_id.revoked', 'project', project.id, {
      revoked_tracking_id_prefix: `${normalizedId.slice(0, 10)}...`,
    }, req),
    ActivityLogService.log(
      project.id,
      userId,
      'tracking_id.revoked',
      `Revoked legacy tracking ID for ${project.name}`,
      'success',
      req ? getClientIp(req) : null
    ),
  ]);

  const state = await getTrackingIdManagementState(project);
  return {
    revokedTrackingId: normalizedId,
    state,
  };
}

export default {
  invalidateTrackingIdCache,
  computeMigrationStatus,
  resolveProjectByTrackingId,
  registerInitialTrackingId,
  recordTrackingIdEvent,
  getTrackingIdManagementState,
  regenerateProjectTrackingId,
  revokeLegacyTrackingId,
};
