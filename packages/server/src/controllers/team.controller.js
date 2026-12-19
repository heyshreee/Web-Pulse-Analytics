import { isUuid } from '../utils/uuid.js';
import { memberRoom } from '../socket/projectRooms.js';
import crypto from 'crypto';
import supabase from '../config/supabase.js';
import { env } from '../config/env.js';
import { policyFor } from '../services/entitlementPolicy.js';
import { resolveAuthorizedProject } from '../utils/projectAuth.js';
import ActivityLogService from '../services/activity.service.js';
import NotificationService from '../services/notification.service.js';
import { logAction } from '../services/audit.service.js';
import asyncHandler from '../utils/asyncHandler.js';
import AppError from '../errors/AppError.js';

function hashInviteToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

async function invitationPolicy(ownerId) {
  let owner = null;
  if (env.cloudMode) {
    const { data, error } = await supabase.from('users')
      .select('plan, custom_limits').eq('id', ownerId).single();
    if (error || !data?.plan) throw new AppError(503, 'Owner unavailable');
    owner = data;
  }
  const policy = policyFor(owner);
  return {
    snapshot: { plan: owner?.plan ?? null, custom_limits: owner?.custom_limits ?? null },
    limit: policy.limits.team_members,
    enabled: policy.features.team_collaboration,
    analyst: policy.features.analyst_role,
  };
}

async function transition(projectId, actor, action, options) {
  const { data, error } = await supabase.rpc('transition_project_invitation', {
    p_project: projectId, p_actor: actor, p_action: action, p_hash: null,
    p_invitation: null, p_email: null, p_role: null, p_policy: null, ...options,
  });
  if (error || !data) throw new AppError(503, 'Invitation change unavailable');
  switch (data.error) {
    case 'missing': throw AppError.notFound('Invitation not found', 'INVITATION_NOT_FOUND');
    case 'inactive': throw AppError.badRequest('Invitation is no longer pending', 'INVITATION_INACTIVE');
    case 'expired': throw AppError.badRequest('Invitation has expired', 'INVITATION_EXPIRED');
    case 'forbidden': throw AppError.forbidden('Invitation not permitted');
    case 'limit': throw AppError.limitExceeded('Project team member limit reached.');
    case 'duplicate': throw AppError.conflict('Member or pending invitation already exists');
    case 'stale': throw AppError.conflict('Team policy changed. Please retry.');
    case undefined: return data;
    default: throw new AppError(503, 'Invitation change unavailable');
  }
}

export const getProjectMembers = asyncHandler(async (req, res) => {
  const project = await resolveAuthorizedProject(req.params.id, req.user.id, 'viewer');

  const ownerId = project.owner_id || project.user_id;
  let plan = null;
  let planConfig = null;
  let limit = null;
  let ownerUser = null;

  if (env.cloudMode) {
    const { data: ownerData } = await supabase
      .from('users')
      .select('plan, custom_limits, email, name')
      .eq('id', ownerId)
      .maybeSingle();
    ownerUser = ownerData;
    if (!ownerUser?.plan) throw new AppError(503, 'Owner unavailable');
    planConfig = policyFor(ownerUser);
    plan = planConfig.plan_id;
    limit = planConfig.limits.team_members;
  } else {
    const { data: ownerData } = await supabase
      .from('users')
      .select('email, name')
      .eq('id', ownerId)
      .maybeSingle();
    ownerUser = ownerData;
  }

  const { data: members, error } = await supabase
    .from('project_members')
    .select('id, project_id, user_id, role, status, created_at')
    .eq('project_id', project.id)
    .order('created_at', { ascending: true });

  const normalizedMembers =
    !error && Array.isArray(members) && members.length > 0
      ? members
      : [
          {
            id: `owner-${ownerId}`,
            project_id: project.id,
            user_id: ownerId,
            role: 'owner',
            status: 'active',
            email: ownerUser?.email || req.user.email,
            name: ownerUser?.name || req.user.name,
          },
        ];

  const { data: invitations } = project.memberRole !== 'owner' ? { data: [] } : await supabase
    .from('project_invitations')
    .select('id, invited_email, role, status, expires_at, created_at')
    .eq('project_id', project.id)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  const pendingList = (invitations ?? []).filter(inv => Date.parse(inv.expires_at) > Date.now());
  const usedSeats = 1 + normalizedMembers.filter(m => m.status === 'active' && m.user_id !== ownerId).length + pendingList.length;

  res.json({
    members: normalizedMembers,
    invitations: pendingList,
    used: usedSeats,
    limit,
    canInvite:
      project.memberRole === 'owner' &&
      (!env.cloudMode || (Boolean(planConfig?.features?.team_collaboration) && (limit == null || usedSeats < limit))),
    plan,
    currentRole: project.memberRole,
  });
});

export const inviteProjectMember = asyncHandler(async (req, res) => {
  const project = await resolveAuthorizedProject(req.params.id, req.user.id, 'owner');
  const { email, role = 'viewer' } = req.body || {};

  let plan = null;
  let seatLimit = null;
  if (env.cloudMode) {
    plan = policyFor(req.user).plan_id;
    const planConfig = policyFor(req.user);
    seatLimit = planConfig.limits.team_members;

    if (!planConfig.features.team_collaboration || seatLimit <= 1) {
      throw AppError.forbidden(
        `Team invitations are not enabled on the ${planConfig.name} plan (maximum ${seatLimit} team member). Upgrade to Lite or higher to invite collaborators.`,
        'TEAM_LIMIT_REACHED',
        {
          used: 1,
          limit: seatLimit,
          plan,
          upgradeRequired: true,
        }
      );
    }
  }

  // Strictly forbid role escalation to 'owner'
  const allowedRoles = !env.cloudMode || policyFor(req.user).features.analyst_role
    ? ['admin', 'analyst', 'viewer']
    : ['admin', 'viewer'];
  if (!allowedRoles.includes(role)) {
    throw AppError.badRequest(
      `Role must be ${allowedRoles.join(', ')} (owner role cannot be assigned)`,
      'INVALID_ROLE'
    );
  }

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    throw AppError.badRequest('Valid member email is required');
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (req.user.email && normalizedEmail === req.user.email.toLowerCase()) {
    throw AppError.badRequest('You cannot invite yourself to your own project');
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const { invitation, recipient } = await transition(project.id, req.user.id, 'create', {
    p_hash: hashInviteToken(rawToken), p_email: normalizedEmail, p_role: role,
    p_policy: await invitationPolicy(project.owner_id || project.user_id),
  });

  if (recipient) {
    await NotificationService.create(
      recipient,
      'Project Invitation',
      `You were invited to join "${project.name}" as ${role}.`,
      'info'
    );
  }

  await ActivityLogService.log(
    project.id,
    req.user.id,
    'team.invitation_created',
    `Invitation created for role ${role}`,
    'success',
    req.ip,
    { role }
  );

  res.status(201).json({
    invitation,
    inviteToken: rawToken,
  });
});

async function respond(req, action) {
  const token = req.params.token || req.body?.token;
  if (!token) throw AppError.badRequest('Invitation token is required');
  const hash = hashInviteToken(token);
  // Discover the lock target only. The transaction verifies the token, actor and state.
  const { data, error } = await supabase.from('project_invitations')
    .select('project_id').eq('token_hash', hash).maybeSingle();
  if (error) throw new AppError(503, 'Invitation lookup unavailable');
  if (!data) throw AppError.notFound('Invitation not found', 'INVITATION_NOT_FOUND');
  let policy = null;
  if (action === 'accept') {
    const { data: project, error: lookupError } = await supabase.from('projects')
      .select('owner_id, user_id').eq('id', data.project_id).single();
    if (lookupError || !project) throw new AppError(503, 'Project unavailable');
    policy = await invitationPolicy(project.owner_id || project.user_id);
  }
  return transition(data.project_id, req.user.id, action, { p_hash: hash, p_policy: policy });
}

export const acceptProjectInvitation = asyncHandler(async (req, res) => {
  const { member } = await respond(req, 'accept');
  await ActivityLogService.log(
    member.project_id, req.user.id, 'team.invitation_accepted',
    `Invitation accepted for role ${member.role}`, 'success', req.ip, { role: member.role }
  );
  res.json({ success: true, member, role: member.role, projectId: member.project_id });
});

export const rejectProjectInvitation = asyncHandler(async (req, res) => {
  const { status } = await respond(req, 'reject');
  res.json({ success: true, status });
});

export const revokeProjectInvitation = asyncHandler(async (req, res) => {
  const project = await resolveAuthorizedProject(req.params.id, req.user.id, 'owner');
  if (!isUuid(req.params.invitationId)) throw AppError.badRequest('Invalid invitation ID');
  const { status } = await transition(project.id, req.user.id, 'revoke', {
    p_invitation: req.params.invitationId,
  });
  res.json({ success: true, status });
});

async function resolveMutableMember(project, targetId) {
  if (!isUuid(targetId)) throw AppError.badRequest('Invalid project member ID');
  const { data, error } = await supabase.from('project_members')
    .select('id, user_id, role')
    .eq('project_id', project.id)
    .or(`user_id.eq.${targetId},id.eq.${targetId}`)
    .maybeSingle();
  if (error) throw new AppError(503, 'Member lookup unavailable');
  if (!data) throw AppError.notFound('Project member not found');
  if (data.role === 'owner' || data.user_id === project.user_id || data.user_id === project.owner_id) {
    throw AppError.forbidden('The project owner cannot be changed', 'PRIVILEGE_ESCALATION_BLOCKED');
  }
  return data;
}

export const removeProjectMember = asyncHandler(async (req, res) => {
  const project = await resolveAuthorizedProject(req.params.id, req.user.id, 'owner');
  const targetId = req.params.memberId || req.params.memberUserId;

  const member = await resolveMutableMember(project, targetId);
  const { data, error } = await supabase.from('project_members')
    .delete()
    .eq('project_id', project.id)
    .eq('id', member.id)
    .eq('user_id', member.user_id)
    .select('id')
    .maybeSingle();
  if (error) throw new AppError(503, 'Member removal unavailable');
  if (!data) throw AppError.notFound('Project member not found');

  const room = memberRoom(project.id, member.id);
  global.io?.in(room).socketsLeave(room);

  await ActivityLogService.log(
    project.id,
    req.user.id,
    'team.member_removed',
    `Removed member ${targetId}`,
    'success',
    req.ip,
    { member_target: targetId }
  );

  await logAction(req.user.id, 'team.member_removed', { projectId: project.id, memberTarget: targetId }, project.id);

  res.json({ success: true });
});

export const updateProjectMemberRole = asyncHandler(async (req, res) => {
  const project = await resolveAuthorizedProject(req.params.id, req.user.id, 'owner');
  const targetId = req.params.memberId || req.params.memberUserId;
  const { role } = req.body || {};

  const allowedRoles = !env.cloudMode || policyFor(req.user).features.analyst_role
    ? ['admin', 'analyst', 'viewer']
    : ['admin', 'viewer'];

  if (!allowedRoles.includes(role)) {
    throw AppError.badRequest(
      `Role must be ${allowedRoles.join(', ')} (privilege escalation to owner is forbidden)`,
      'INVALID_ROLE'
    );
  }

  const member = await resolveMutableMember(project, targetId);
  const { data: updated, error } = await supabase
    .from('project_members')
    .update({ role })
    .eq('project_id', project.id)
    .eq('id', member.id)
    .eq('user_id', member.user_id)
    .select('id, project_id, user_id, role, status, created_at')
    .maybeSingle();
  if (error) throw new AppError(503, 'Member update unavailable');
  if (!updated) throw AppError.notFound('Project member not found');

  await logAction(
    req.user.id,
    'team.role_changed',
    { projectId: project.id, memberTarget: targetId, newRole: role },
    project.id
  );

  res.json(updated);
});

export default {
  getProjectMembers,
  inviteProjectMember,
  acceptProjectInvitation,
  rejectProjectInvitation,
  revokeProjectInvitation,
  removeProjectMember,
  updateProjectMemberRole,
};
