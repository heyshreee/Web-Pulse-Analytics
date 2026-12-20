import { Router } from 'express';
import supabase from '../../config/supabase.js';
import auth from '../../middlewares/auth.js';
import { apiPlanLimiter, dashboardIpLimiter } from '../../middlewares/rateLimiter.js';
import { requireSurfaceAccess } from '../../middlewares/entitlements.js';
import AppError from '../../errors/AppError.js';
import asyncHandler from '../../utils/asyncHandler.js';
import { isUuid } from '../../utils/uuid.js';
import { validateEmail } from '../../utils/validators.js';

const router = Router();
router.use(dashboardIpLimiter, auth, apiPlanLimiter, requireSurfaceAccess());
router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

const unavailable = () => new AppError(503, 'Organization service unavailable');
router.get('/', asyncHandler(async (req, res) => {
  const { data, error } = await supabase.rpc('list_organizations', { p_user: req.user.id });
  if (error || !Array.isArray(data)) throw unavailable();
  res.json(data);
}));

const fields = {
  create: ['name'], rename: ['name'], delete: [], invite: ['email', 'role'],
  role: ['role'], accept: ['status'], remove: [], attach: ['projectId'], detach: [],
};

function change(action) {
  return asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const operation = action === 'role' && body.status === 'active' ? 'accept' : action;
    const expected = fields[operation];
    if (typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).length !== expected.length ||
        !expected.every(key => Object.hasOwn(body, key) && typeof body[key] === 'string') ||
        !Object.values(req.params).every(isUuid)) {
      throw AppError.badRequest('Invalid organization request');
    }
    const { id, memberId, projectId } = req.params;
    if (operation === 'accept' && memberId !== req.user.id) {
      throw AppError.forbidden('Only the invitee can accept an invitation');
    }
    const args = { p_user: req.user.id, p_action: operation };
    if (id) args.p_org = id;
    if (memberId) args.p_member = memberId;
    if (expected.includes('name')) {
      args.p_name = body.name.trim();
      if (!args.p_name || args.p_name.length > 100 || /\p{Cc}/u.test(args.p_name)) {
        throw AppError.badRequest('Invalid organization name');
      }
    }
    if (expected.includes('email')) {
      args.p_email = body.email.trim().toLowerCase();
      if (!validateEmail(args.p_email)) throw AppError.badRequest('Invalid invitation email');
    }
    if (expected.includes('role')) {
      if (!['admin', 'member', 'viewer'].includes(body.role)) throw AppError.badRequest('Invalid role');
      args.p_role = body.role;
    }
    if (operation === 'attach' || operation === 'detach') {
      args.p_project = projectId ?? body.projectId;
      if (!isUuid(args.p_project)) throw AppError.badRequest('Invalid project');
    }

    const { data, error } = await supabase.rpc('manage_organization', args);
    if (error) throw unavailable();
    switch (data?.error) {
      case 'NOT_FOUND': throw AppError.notFound('Organization resource unavailable');
      case 'FORBIDDEN': throw AppError.forbidden('Insufficient organization permissions');
      case 'INVALID_INPUT': throw AppError.badRequest('Invalid organization request');
      case 'CONFLICT': throw AppError.conflict('Organization resource already exists or has changed');
    }
    if (!isUuid(data?.id)) throw unavailable();
    res.status(operation === 'create' ? 201 : 200).json({ id: data.id });
  });
}

router.post('/', change('create'));
router.patch('/:id', change('rename'));
router.delete('/:id', change('delete'));
router.post('/:id/members', change('invite'));
router.patch('/:id/members/:memberId', change('role'));
router.delete('/:id/members/:memberId', change('remove'));
router.post('/:id/projects', change('attach'));
router.delete('/:id/projects/:projectId', change('detach'));

export default router;
