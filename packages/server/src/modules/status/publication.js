import AppError from '../../errors/AppError.js';
import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/ApiResponse.js';
import { isUuid } from '../../utils/uuid.js';
import { call, check, fields, slug } from './api.js';
import { notificationsEnabled } from './consent.js';

export const publicSite = asyncHandler(async (req, res) => {
  if (!slug(req.params.slug)) throw AppError.notFound('Status resource unavailable');
  check(req.body === undefined && Object.keys(req.query).length <= 1);
  fields(req.query, { components: isUuid, incidents: isUuid, maintenance: isUuid });
  const data = await call(notificationsEnabled() ? 'status_delivery_site' : 'status_site', {
    p_slug: req.params.slug,
    p_data: req.query,
  });
  res.set('Cache-Control', 'private, no-cache, must-revalidate');
  success(res, data);
});

const pagination = {
  limit: (value) => typeof value === 'string' && /^([1-9][0-9]?|100)$/.test(value),
  cursor: isUuid,
};

export const publicRead = (section) =>
  asyncHandler(async (req, res) => {
    if (!slug(req.params.slug)) throw AppError.notFound('Status resource unavailable');
    check(req.body === undefined);
    fields(req.query, section === 'summary' || section === 'history' ? {} : pagination);
    const data = await call('status_snapshot', {
      p_slug: req.params.slug,
      p_section: section,
      p_limit: Number(req.query.limit ?? 25),
      p_cursor: req.query.cursor ?? null,
    });
    // Express computes the ETag from the public response only, after authorization.
    res.set('Cache-Control', 'public, no-cache, must-revalidate');
    success(res, data);
  });
