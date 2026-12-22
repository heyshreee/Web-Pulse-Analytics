import express from 'express';
const router = express.Router();
import csrf from '../../middlewares/csrf.js';
import { env } from '../../config/env.js';
import { healthCheck } from '../../utils/ApiResponse.js';

// Import sub-routers
import authRoutes from './auth.routes.js';
import projectRoutes from './projects.routes.js';
import organizationRoutes from './organizations.routes.js';
import { management, publication } from '../../modules/status/routes.js';
import analyticsRoutes from './analytics.routes.js';
import trackRoutes from './track.routes.js';
import usageRoutes from './usage.routes.js';
import notificationRoutes from './notification.routes.js';
import activityRoutes from './activity.routes.js';
import adminRoutes from './admin.routes.js';
import paymentRoutes from './payment.routes.js';
import userRoutes from './user.routes.js';
import metaRoutes from './meta.routes.js';
import planRoutes from '../plan.routes.js';
import auditRoutes from './audit.routes.js';
import alphaRoutes from './alpha.routes.js';

// Apply CSRF protection to all non-GET v1 routes, except public tracking
router.use((req, res, next) => {
    if (req.path.startsWith('/track')) {
        return next();
    }
    csrf(req, res, next);
});

// Health check
router.get('/health', healthCheck);

// Mount sub-routers
router.use('/auth', authRoutes);
router.use('/projects', projectRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/track', trackRoutes);
router.use('/usage', usageRoutes);

const requireCloudEdition = (message) => (_req, res, next) => {
    if (!env.cloudMode) {
        return res.status(403).json({
            success: false,
            error: message,
            code: 'EDITION_FEATURE_DISABLED',
        });
    }
    return next();
};

router.use('/notifications', notificationRoutes);
router.use('/activity', activityRoutes);
router.use('/organizations', requireCloudEdition('Organizations disabled'), organizationRoutes);
router.use('/status', management);
router.use('/public/status', publication);
router.use('/admin', requireCloudEdition('Administration disabled'), adminRoutes);
router.use('/payment', paymentRoutes);
router.use('/user', userRoutes);
router.use('/meta', metaRoutes);
router.use('/plans', requireCloudEdition('Commercial plans are disabled in Community Edition'), planRoutes);
router.use('/audit-logs', auditRoutes);
router.use('/alpha', alphaRoutes);

export default router;
