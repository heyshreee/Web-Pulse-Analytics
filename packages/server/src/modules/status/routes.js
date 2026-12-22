import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env.js';
import auth from '../../middlewares/auth.js';
import { apiPlanLimiter, dashboardIpLimiter } from '../../middlewares/rateLimiter.js';
import { requireFeature, requireSurfaceAccess } from '../../middlewares/entitlements.js';
import { windowStore } from '../../services/windowStore.js';
import AppError from '../../errors/AppError.js';
import pages from './pages.js';
import monitors from './monitors.js';
import operations from './operations.js';
import { publicRead, publicSite } from './publication.js';

export const management = Router();
export const publication = Router();

function enabled(_req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  if (!env.cloudMode || process.env.WP_STATUS_ENABLED !== 'true') {
    return next(AppError.notFound('Status unavailable'));
  }
  next();
}

management.use(
  enabled,
  dashboardIpLimiter,
  auth,
  apiPlanLimiter,
  requireSurfaceAccess(),
  requireFeature('status_pages'),
);
management.use(pages);
management.use(monitors);
management.use(operations);
publication.use(
  enabled,
  rateLimit({
    store: windowStore('status-public'),
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, error: 'Too many status requests', code: 'RATE_LIMITED' },
  }),
);
publication.get('/:slug', publicRead('summary'));
publication.get('/:slug/site', publicSite);
for (const section of ['components', 'incidents', 'maintenance', 'history']) {
  publication.get('/:slug/' + section, publicRead(section));
}
