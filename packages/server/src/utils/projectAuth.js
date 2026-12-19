import supabase from '../config/supabase.js';
import { isUuid } from './uuid.js';
import AppError from '../errors/AppError.js';

export function hasActiveMembership(member) {
  return member?.status === 'active' && ['viewer', 'analyst', 'editor', 'admin'].includes(member.role);
}

export async function listAccessibleProjects(userId) {
  const { data, error } = await supabase.rpc('list_accessible_projects', { p_user: userId });
  if (error || !Array.isArray(data)) {
    throw new AppError(503, 'Project list unavailable', 'PROJECT_LIST_UNAVAILABLE');
  }
  return data;
}

const ROLE_RANK = {
  viewer: 1,
  analyst: 2,
  editor: 3,
  admin: 3,
  owner: 4,
};

/**
 * Resolves a project by UUID, tracking_id, or name and enforces role-based access
 * for the project owner or an active project_members row.
 *
 * Roles:
 * - viewer: read-only analytics access
 * - admin: manage project settings, origins, and analytics
 * - owner: full control (team management, billing, share revocation, deletion)
 */
export async function resolveAuthorizedProject(idOrName, userId, requiredRole = 'viewer') {
  if (!idOrName || !userId) {
    throw AppError.notFound('Project not found');
  }

  let query = supabase
    .from('projects')
    .select('id, name, user_id, owner_id, tracking_id, timezone, is_active, archived_at, allowed_origins, description');

  if (isUuid(idOrName)) {
    query = query.eq('id', idOrName);
  } else if (String(idOrName).startsWith('trk_')) {
    query = query.eq('tracking_id', idOrName);
  } else {
    query = query.eq('name', idOrName);
  }

  const { data: projects, error } = await query;
  if (error) throw error;

  const list = Array.isArray(projects) ? projects : projects ? [projects] : [];
  if (list.length === 0) {
    throw AppError.notFound('Project not found');
  }

  // First check direct ownership
  const owned = list.find((p) => p.user_id === userId || p.owner_id === userId);
  if (owned) {
    return { ...owned, memberRole: 'owner' };
  }

  const minRank = ROLE_RANK[requiredRole] ?? 1;
  let authorized;
  if (list.length === 1) {
    const { data: member, error: membershipError } = await supabase
      .from('project_members')
      .select('role, status')
      .eq('project_id', list[0].id)
      .eq('user_id', userId)
      .maybeSingle();
    if (membershipError) throw new AppError(503, 'Project access unavailable');
    if (hasActiveMembership(member)) authorized = { ...list[0], memberRole: member.role };
  } else {
    // A legacy name can match many owners. Resolve membership in one read.
    const accessible = await listAccessibleProjects(userId);
    const roles = new Map(accessible.map(p => [p.id, p.memberRole]));
    const matches = list.filter(p => roles.has(p.id));
    if (matches.length > 1) throw AppError.conflict('Select a project by ID', 'AMBIGUOUS_PROJECT');
    if (matches.length) authorized = { ...matches[0], memberRole: roles.get(matches[0].id) };
  }
  if (!authorized) throw AppError.notFound('Project not found');
  if (ROLE_RANK[authorized.memberRole] < minRank) {
    throw AppError.forbidden(
      `Insufficient project permissions (${requiredRole} role required).`,
      'INSUFFICIENT_ROLE',
      { requiredRole, currentRole: authorized.memberRole }
    );
  }
  return authorized;
}

export default {
  resolveAuthorizedProject,
};
