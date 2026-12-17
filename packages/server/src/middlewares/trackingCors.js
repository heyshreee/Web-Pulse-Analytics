import { isSafeApiKey } from '@webpulse/utilities';
import { isValidTrackingId } from '@webpulse/tracker';
import ActivityLogService from '../services/activity.service.js';
import NotificationService from '../services/notification.service.js';
import originService from '../services/origin.service.js';
import trackingIdService from '../services/trackingId.service.js';
import { allowedOrigins } from '../config/origins.js';
import { extractExactOriginFromHeaders } from '../utils/origin.js';
import { getClientIp } from '../utils/ip.js';

/**
 * CORS for public tracking ingestion.
 *
 * - Dashboard origins may send credentials.
 * - Customer-site origins are matched against exact verified `project_origins`
 *   (no wildcard or automatic subdomain matching) and never receive credentials.
 * - Endpoints without a project path identifier validate origin in the controller
 *   once the tracking ID / API key is resolved.
 */
const trackingCors = async (req, res, next) => {
  try {
    const origin = req.headers.origin;
    const { trackingId, id } = req.params;
    const projectId = trackingId || id;
    const ip = getClientIp(req);

    res.header('Vary', 'Origin');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.header(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-API-Key, X-Requested-With, Accept, Cache-Control, Pragma'
    );

    if (!origin) {
      return next();
    }

    // Browser origins are serialized HTTP(S) origins, never a URL with a path.
    let requestOrigin;
    try {
      const parsed = new URL(origin);
      if (['http:', 'https:'].includes(parsed.protocol)) requestOrigin = parsed.origin;
    } catch {
      // Reject malformed origins without granting access.
    }
    if (!requestOrigin || requestOrigin !== origin) {
      return res.status(403).json({ success: false, error: 'Invalid tracking origin' });
    }
    const dashboardOrigin = allowedOrigins.find(value => value === requestOrigin);

    if (dashboardOrigin) {
      res.header('Access-Control-Allow-Origin', dashboardOrigin);
      res.header('Access-Control-Allow-Credentials', 'true');
      if (req.method === 'OPTIONS') return res.status(204).end();
      return next();
    }

    if (!projectId) {
      res.header('Access-Control-Allow-Origin', requestOrigin);
      if (req.method === 'OPTIONS') return res.status(204).end();
      return next();
    }

    if (!isSafeApiKey(projectId) || !isValidTrackingId(projectId)) {
      if (req.method === 'OPTIONS') return res.status(400).end();
      return res.status(400).json({
        error: 'INVALID_TRACKING_ID',
        message: 'Invalid tracking ID format',
      });
    }

    const resolved = await trackingIdService.resolveProjectByTrackingId(
      projectId,
      'id, name, user_id, allowed_origins, is_active'
    );

    if (resolved.revoked) {
      if (req.method === 'OPTIONS') return res.status(403).end();
      return res.status(403).json({
        error: 'TRACKING_ID_REVOKED',
        message: 'This tracking ID has been revoked',
      });
    }

    const project = resolved.project;

    if (!project) {
      if (req.method === 'OPTIONS') return res.status(204).end();
      return next();
    }

    if (project.is_active === false) {
      if (project.user_id) {
        await ActivityLogService.log(
          project.id,
          project.user_id,
          'project.blocked',
          'Request blocked: Project is disabled',
          'failure',
          ip,
          {
            resource: req.originalUrl,
            http_method: req.method,
            http_status: 403,
            user_agent: req.headers['user-agent'],
            event_type: 'project.blocked',
          }
        );
      }

      if (req.method !== 'OPTIONS') {
        return res.status(403).json({
          error: 'PROJECT_DISABLED',
          message: 'Project is disabled',
        });
      }
      return res.status(204).end();
    }

    const exactOrigin = extractExactOriginFromHeaders(req);
    const origins = await originService.ingestionOrigins(project);

    if (origins.length === 0) {
      res.header('Access-Control-Allow-Origin', requestOrigin);
      if (req.method === 'OPTIONS') return res.status(204).end();
      return next();
    }

    const matched = exactOrigin ? origins.find((o) => o.origin === exactOrigin) : null;
    if ((matched?.status === 'verified' || matched?.status === 'allowed') && matched.origin === requestOrigin) {
      res.header('Access-Control-Allow-Origin', requestOrigin);
      if (req.method === 'OPTIONS') return res.status(204).end();
      return next();
    }

    if (project.user_id) {
      await NotificationService.create(
        project.user_id,
        'Security Alert: Unauthorized Origin Blocked',
        `Blocked request from ${matched?.status || 'unregistered'} origin "${origin}" for project "${project.name || project.id}".`,
        'security'
      );
      await ActivityLogService.log(
        project.id,
        project.user_id,
        'security.alert',
        `Blocked request from unauthorized origin: ${origin}`,
        'failure',
        ip,
        {
          resource: req.originalUrl,
          http_method: req.method,
          http_status: 403,
          user_agent: req.headers['user-agent'],
          event_type: 'security.alert',
          origin,
        }
      );
    }

    if (req.method !== 'OPTIONS') {
      return res.status(403).json({
        error: matched?.status === 'blocked' ? 'ORIGIN_BLOCKED' : matched ? 'ORIGIN_NOT_VERIFIED' : 'ORIGIN_NOT_ALLOWED',
        message: 'Origin not verified or permitted by this project policy',
      });
    }
    return res.status(204).end();
  } catch (err) {
    next(err);
  }
};

export default trackingCors;
