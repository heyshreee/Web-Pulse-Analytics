import express from 'express';
const router = express.Router();
import visitorController from '../controllers/visitor.controller.js';
import rateLimiter, { dashboardIpLimiter, apiPlanLimiter } from '../middlewares/rateLimiter.js';
import auth from '../middlewares/auth.js';

// Public endpoint for tracking (no auth required)
router.post('/track', rateLimiter, visitorController.trackVisitor);

// Protected endpoints
router.get('/live', dashboardIpLimiter, auth, apiPlanLimiter, visitorController.getLiveVisitors);
router.get('/dashboard-stats', dashboardIpLimiter, auth, apiPlanLimiter, visitorController.getDashboardStats);

export default router;
