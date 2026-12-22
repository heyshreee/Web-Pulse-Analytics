import AppError from '../../errors/AppError.js';
import asyncHandler from '../../utils/asyncHandler.js';
import { success } from '../../utils/ApiResponse.js';
import { isUuid } from '../../utils/uuid.js';
import { call, check, fields, slug } from './api.js';

const pagination = {
  limit: (value) => typeof value === 'string' && /^([1-9][0-9]?|100)$/.test(value),
  cursor: isUuid,
};

export const publicRead = (section) =>
  asyncHandler(async (req, res) => {
    if (!slug(req.params.slug)) throw AppError.notFound('Status resource unavailable');
    check(req.body === undefined);
    fields(req.query, section === 'summary' || section === 'history' ? {} : pagination);
    const data = await call('status_public_api', {
      p_slug: req.params.slug,
      p_section: section,
      p_limit: Number(req.query.limit ?? 25),
      p_cursor: req.query.cursor ?? null,
    });
    // Express computes the ETag from the public response only, after authorization.
    res.set('Cache-Control', 'public, no-cache, must-revalidate');
    success(res, data);
  });
