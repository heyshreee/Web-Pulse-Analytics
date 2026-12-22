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
import { enabled as notifications, consentLimit, consent } from './consent.js';
import { bool, endpoint, text } from './api.js';
import { hookRoutes } from './webhooks.js';
import { domainRoutes, domainSite } from './domains.js';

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
management.use(domainRoutes());
management.use('/webhooks', notifications, hookRoutes());
management.post(
  '/incidents/:id/postmortems',
  notifications,
  endpoint('status_postmortem', 'postmortem.create', { message: text(1900), visible: bool }, [
    'message',
    'visible',
  ]),
);
const delivery = endpoint.bind(null, 'status_delivery_admin');
const offset = { offset: (v) => typeof v === 'string' && /^\d{1,8}$/.test(v) };
management.get('/pages/:id/subscribers', notifications, delivery('subscriber.list', offset));
management.get('/pages/:id/notifications', notifications, delivery('delivery.list', offset));
management.patch(
  '/pages/:id/subscriptions',
  notifications,
  delivery('delivery.settings', { enabled: bool }, ['enabled']),
);
management.delete('/subscribers/:id', notifications, delivery('subscriber.remove'));
management.post(
  '/notifications/:id/review',
  notifications,
  delivery('delivery.review', { accepted: bool }, ['accepted']),
);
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
publication.get('/domains/:host/site', ...domainSite);
for (const action of ['subscribe', 'verify', 'unsubscribe']) {
  publication.post('/:slug/' + action, notifications, consentLimit, consent(action));
}
for (const section of ['components', 'incidents', 'maintenance', 'history']) {
  publication.get('/:slug/' + section, publicRead(section));
}
