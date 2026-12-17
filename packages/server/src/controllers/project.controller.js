import supabase from '../config/supabase.js';
import { generateTrackingId, isUuid } from '../utils/uuid.js';
import usageService from '../services/usage.service.js';
import NotificationService from '../services/notification.service.js';
import ActivityLogService from '../services/activity.service.js';
import { logAction } from '../services/audit.service.js';
import originService from '../services/origin.service.js';
import shareService from '../services/share.service.js';
import trackingIdService from '../services/trackingId.service.js';
import { resolveAuthorizedProject } from '../utils/projectAuth.js';
import { getPlanLimits } from '../config/plans.js';
import asyncHandler from '../utils/asyncHandler.js';
import AppError from '../errors/AppError.js';
import { parseAndNormalizeOrigin } from '../utils/origin.js';

function normalizeAllowedOrigins(value) {
    if (value == null || value === '') return [];
    if (typeof value !== 'string') throw AppError.badRequest('Expected comma-separated origins', 'INVALID_ORIGIN');
    const entries = value.split(',').map(item => item.trim()).filter(Boolean);
    return [...new Set(entries.map(entry => {
        const parsed = parseAndNormalizeOrigin(entry);
        if (!parsed.valid) throw AppError.badRequest(parsed.error, 'INVALID_ORIGIN');
        return parsed.origin;
    }))];
}

export const createProject = asyncHandler(async (req, res) => {
    const { name, allowedOrigins, description } = req.body;
    const userId = req.user.id;

    if (!name) {
        throw AppError.badRequest('Project name is required');
    }

    if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
        throw AppError.badRequest('Project name can only contain letters, numbers, underscores, and hyphens');
    }

    // Check limits before creating project
    const limitCheck = await usageService.checkLimit(userId, 'create_project');
    if (!limitCheck.canTrack) {
        throw AppError.limitExceeded(limitCheck.reason);
    }

    // Check if project with same name exists
    const { data: existingProjects } = await supabase
        .from('projects')
        .select('id')
        .eq('user_id', userId)
        .eq('name', name);

    if (existingProjects && existingProjects.length > 0) {
        throw AppError.badRequest('Project with this name already exists');
    }

    const usage = await usageService.calculateUsage(userId);
    const planLimits = getPlanLimits(usage.plan || req.user?.plan || 'nano');

    // Validate allowed origins count against plan limit
    const originsArray = normalizeAllowedOrigins(allowedOrigins);
    const originsLimit = planLimits.allowedOriginsLimit ?? planLimits.limits?.origins_per_project ?? 1;
    if (originsArray.length > originsLimit) {
        throw AppError.limitExceeded(`Origin limit reached on ${usage.plan} plan (${originsArray.length} requested / ${originsLimit} allowed). Remove origins or upgrade your plan.`);
    }

    const trackingId = generateTrackingId();

    const { data: project, error } = await supabase
        .from('projects')
        .insert({
            name,
            user_id: userId,
            tracking_id: trackingId,
            allowed_origins: originsArray.join(',') || null,
            ...(description ? { description } : {})
        })
        .select()
        .single();

    if (error) throw error;

    // Register owner in project_members & any initial origins as pending verification
    try {
        await trackingIdService.registerInitialTrackingId({
            projectId: project.id,
            trackingId,
            userId,
        });
        await supabase.from('project_members').upsert(
            { project_id: project.id, user_id: userId, role: 'owner', status: 'active' },
            { onConflict: 'project_id,user_id', ignoreDuplicates: true }
        );
        for (const rawOrigin of originsArray) {
            await originService.registerOrigin({
                projectId: project.id,
                userId,
                rawOrigin,
            }).catch(() => {});
        }
    } catch {
        // Non-fatal if optional tables are not yet migrated in a mocked test
    }

    // Initialize counter
    await supabase.from('counters').insert({
        project_id: project.id,
        count: 0
    });

    // Initialize project settings with sane defaults
    await supabase
        .from('project_settings')
        .upsert({ project_id: project.id }, { onConflict: 'project_id', ignoreDuplicates: true });

    // Notify user
    await NotificationService.create(
        userId,
        'Project Created',
        `Project "${project.name}" has been successfully created.`,
        'success'
    );

    // Check if limit reached after creation
    const { count } = await supabase
        .from('projects')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId);

    const updatedUsageAfterCreate = await usageService.calculateUsage(userId);
    if (count >= updatedUsageAfterCreate.projectLimit) {
        await NotificationService.create(
            userId,
            'Plan Limit Reached',
            `You have reached the maximum number of projects (${updatedUsageAfterCreate.projectLimit}) for your plan. Upgrade to create more.`,
            'warning'
        );
    }

    // Activity Log
    await ActivityLogService.log(
        project.id,
        userId,
        'project.create',
        `Project "${project.name}" created`,
        'success',
        req.ip,
        {
            resource: '/projects',
            http_method: 'POST',
            http_status: 201,
            user_agent: req.headers['user-agent']
        }
    );

    // Emit usage update
    if (global.io) {
        const updatedUsage = await usageService.calculateUsage(userId);
        global.io.to(`user_${userId}`).emit('usage_update', updatedUsage);
    }

    res.status(201).json(project);
});

export const getProjects = asyncHandler(async (req, res) => {
    const userId = req.user.id;

    const { data: projects, error } = await supabase
        .from('projects')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

    if (error) throw error;

    res.json(projects);
});

export const getProject = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;

    let query = supabase
        .from('projects')
        .select('*')
        .eq('user_id', userId);

    if (isUuid(id)) {
        query = query.eq('id', id);
    } else {
        // Decode URL encoded name if necessary, though express usually handles it
        query = query.eq('name', id);
    }

    const { data: project, error } = await query.maybeSingle();

    if (error) throw error;
    if (!project) throw AppError.notFound('Project not found');

    res.json(project);
});

export const deleteProject = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;

    let projectId = id;
    if (!isUuid(id)) {
        const { data: project } = await supabase
            .from('projects')
            .select('id')
            .eq('name', id)
            .eq('user_id', userId)
            .single();

        if (!project) throw AppError.notFound('Project not found');
        projectId = project.id;
    }

    // Manual Cascade Delete (in case DB constraints are missing)
    // 1. Delete Page Views
    await supabase.from('page_views').delete().eq('project_id', projectId);

    // 2. Delete Visitors
    await supabase.from('visitors').delete().eq('project_id', projectId);

    // 3. Delete Counters
    await supabase.from('counters').delete().eq('project_id', projectId);

    // 4. Delete Usages
    await supabase.from('usages').delete().eq('project_id', projectId);

    // 5. Delete Project
    const { error } = await supabase
        .from('projects')
        .delete()
        .eq('id', projectId)
        .eq('user_id', userId);

    if (error) throw error;

    // Audit Log
    await logAction(userId, 'PROJECT_DELETE', { projectId });

    // Notify user
    await NotificationService.create(
        userId,
        'Project Deleted',
        `Project has been successfully deleted.`,
        'system'
    );

    // Activity Log
    await ActivityLogService.log(
        projectId,
        userId,
        'project.delete',
        `Project deleted`,
        'success',
        req.ip,
        {
            resource: `/projects/${id}`,
            http_method: 'DELETE',
            http_status: 200,
            user_agent: req.headers['user-agent']
        }
    );

    // Emit usage update
    if (global.io) {
        const updatedUsage = await usageService.calculateUsage(userId);
        global.io.to(`user_${userId}`).emit('usage_update', updatedUsage);
    }

    res.json({ success: true });
});

export const updateProject = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { name, allowedOrigins, targetUrl, isActive, timezone, notifications, environment, description } = req.body;
    const userId = req.user.id;

    let projectId = id;
    if (!isUuid(id)) {
        const { data: project } = await supabase
            .from('projects')
            .select('id')
            .eq('name', id)
            .eq('user_id', userId)
            .single();

        if (!project) throw AppError.notFound('Project not found');
        projectId = project.id;
    }

    const updates = {};
    if (name) {
        if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
            throw AppError.badRequest('Project name can only contain letters, numbers, underscores, and hyphens');
        }
        updates.name = name;
    }

    // Validate allowed origins count against plan limit
    if (allowedOrigins !== undefined) {
        const originsArray = normalizeAllowedOrigins(allowedOrigins);
        const usage = await usageService.calculateUsage(userId);
        const allowedOriginsLimit = usage.plan ? usageService.getPlanLimits(usage.plan).allowedOriginsLimit : 1;

        if (originsArray.length > allowedOriginsLimit) {
            throw AppError.limitExceeded(`Domain limit reached on ${usage.plan} plan (${originsArray.length} requested / ${allowedOriginsLimit} allowed). Remove domains or upgrade your plan.`);
        }
        updates.allowed_origins = originsArray.join(',') || null;
    }

    if (targetUrl !== undefined) updates.target_url = targetUrl;
    if (isActive !== undefined) updates.is_active = isActive;
    if (timezone) updates.timezone = timezone;
    if (notifications) updates.notifications = notifications;
    if (environment !== undefined) updates.environment = environment;
    if (description !== undefined) updates.description = description;

    const { data: updatedProject, error } = await supabase
        .from('projects')
        .update(updates)
        .eq('id', projectId)
        .eq('user_id', userId)
        .select()
        .single();

    if (error) throw error;

    // Log Activity
    if (isActive !== undefined) {
        await ActivityLogService.log(
            projectId,
            userId,
            'project.status',
            `Project ${isActive ? 'enabled' : 'disabled'}`,
            isActive ? 'success' : 'warning',
            req.ip,
            {
                resource: `/projects/${id}`,
                http_method: 'PATCH',
                http_status: 200,
                user_agent: req.headers['user-agent']
            }
        );
    } else if (Object.keys(updates).length > 0) {
        await ActivityLogService.log(
            projectId,
            userId,
            'project.update',
            'Project settings were updated',
            'success',
            req.ip,
            {
                resource: `/projects/${id}`,
                http_method: 'PATCH',
                http_status: 200,
                user_agent: req.headers['user-agent']
            }
        );
    }

    // Notify user
    await NotificationService.create(
        userId,
        'Project Updated',
        `Settings for project "${updatedProject.name}" have been updated.`,
        'success'
    );

    if (allowedOrigins !== undefined) {
        await NotificationService.create(
            userId,
            'Security Update',
            `Allowed origins for project "${updatedProject.name}" have been modified.`,
            'security'
        );
    }

    if (isActive !== undefined) {
        const status = isActive ? 'enabled' : 'disabled';
        await NotificationService.create(
            userId,
            'Project Status Changed',
            `Project "${updatedProject.name}" has been ${status}.`,
            isActive ? 'success' : 'warning'
        );
    }

    res.json(updatedProject);
});

export const getShareReport = asyncHandler(async (req, res) => {
    const { shareToken } = req.params;

    const { data: project } = await supabase
        .from('projects')
        .select('id, name, timezone, created_at')
        .eq('share_token', shareToken)
        .single();

    if (!project) {
        throw AppError.notFound('Report not found or link is invalid');
    }

    // Default range 30d for report
    let timezone = project.timezone || 'UTC';
    const tzMap = {
        '(GMT+05:30) Chennai, Kolkata, Mumbai, New Delhi': 'Asia/Kolkata',
        '(GMT+00:00) UTC': 'UTC',
        '(GMT-05:00) Eastern Time (US & Canada)': 'America/New_York',
        '(GMT-08:00) Pacific Time (US & Canada)': 'America/Los_Angeles'
    };
    if (tzMap[timezone]) timezone = tzMap[timezone];

    let startDate = new Date();
    startDate.setDate(startDate.getDate() - 29);
    const startDateStr = startDate.toISOString();

    // 1. Traffic Data
    const { data: dailyViews } = await supabase
        .from('page_views')
        .select('created_at')
        .eq('project_id', project.id)
        .gte('created_at', startDateStr);

    const trafficMap = {};
    for (let i = 29; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateInTz = new Date(d.toLocaleString('en-US', { timeZone: timezone }));
        const key = dateInTz.getFullYear() + '-' + String(dateInTz.getMonth() + 1).padStart(2, '0') + '-' + String(dateInTz.getDate()).padStart(2, '0');
        trafficMap[key] = 0;
    }

    dailyViews?.forEach(v => {
        const dateInTz = new Date(new Date(v.created_at).toLocaleString('en-US', { timeZone: timezone }));
        const key = dateInTz.getFullYear() + '-' + String(dateInTz.getMonth() + 1).padStart(2, '0') + '-' + String(dateInTz.getDate()).padStart(2, '0');
        if (trafficMap[key] !== undefined) trafficMap[key]++;
    });

    const trafficData = Object.keys(trafficMap).map(key => {
        const [year, month, day] = key.split('-').map(Number);
        const localDate = new Date(year, month - 1, day);
        return {
            name: localDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
            views: trafficMap[key],
            fullDate: key
        };
    }).sort((a, b) => a.fullDate.localeCompare(b.fullDate));

    // 2. Top Referrers
    const { data: sources } = await supabase
        .from('visitors')
        .select('referrer')
        .eq('project_id', project.id)
        .gte('last_seen', startDateStr);

    const sourceMap = {};
    sources?.forEach(s => {
        let ref = 'Direct';
        if (s.referrer) try { ref = new URL(s.referrer).hostname; } catch (_e) { ref = s.referrer; }
        sourceMap[ref] = (sourceMap[ref] || 0) + 1;
    });

    const topReferrers = Object.entries(sourceMap)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5)
        .map((s, i) => ({ ...s, color: ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6'][i] || '#CBD5E1' }));

    // 3. Device Stats
    const { data: devices } = await supabase
        .from('visitors')
        .select('device_type')
        .eq('project_id', project.id)
        .gte('last_seen', startDateStr);

    const deviceMap = {};
    devices?.forEach(d => {
        const type = d.device_type || 'desktop';
        deviceMap[type] = (deviceMap[type] || 0) + 1;
    });

    const deviceStats = Object.keys(deviceMap).map(key => ({
        name: key.charAt(0).toUpperCase() + key.slice(1),
        value: deviceMap[key],
        color: key === 'desktop' ? '#3B82F6' : key === 'mobile' ? '#10B981' : '#F59E0B'
    }));

    // 4. Unique Visitors
    const { count: uniqueVisitors } = await supabase
        .from('visitors')
        .select('*', { count: 'exact', head: true })
        .eq('project_id', project.id)
        .gte('last_seen', startDateStr);

    // 5. Total Views & Current Month
    const { data: counter } = await supabase
        .from('counters')
        .select('count')
        .eq('project_id', project.id)
        .single();

    const currentMonth = new Date().toISOString().slice(0, 7);
    const { data: usage } = await supabase
        .from('usages')
        .select('views')
        .eq('project_id', project.id)
        .eq('month', currentMonth)
        .single();

    res.json({
        project: {
            name: project.name,
            timezone: project.timezone,
            created_at: project.created_at
        },
        stats: {
            total_views: counter?.count || 0,
            current_month_views: usage?.views || 0,
            uniqueVisitors: uniqueVisitors || 0,
            trafficData,
            topReferrers,
            deviceStats
        }
    });
});

export const regenerateShareToken = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;

    let projectQuery = supabase
        .from('projects')
        .select('id, name, user_id')
        .eq('user_id', userId);
    projectQuery = isUuid(id) ? projectQuery.eq('id', id) : projectQuery.eq('name', id);

    const { data: project } = await projectQuery.single();
    if (!project) throw AppError.notFound('Project not found');

    const created = await shareService.createSharedReport({
        project,
        user: req.user,
        body: req.body || {}
    });

    // Notify user
    await NotificationService.create(
        userId,
        'Report Generated',
        `A new public report link has been generated for project "${project.name || 'Unknown'}".`,
        'activity'
    );

    // Emit usage update
    if (global.io) {
        const updatedUsage = await usageService.calculateUsage(userId);
        global.io.to(`user_${userId}`).emit('usage_update', updatedUsage);
    }

    res.json({
        share_token: created.share_token,
        expires_at: created.report?.expires_at || null,
        report: created.report,
        quota: created.quota
    });
});

export const revokeShareToken = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;
    const reportId = req.body?.reportId || req.query?.reportId || null;

    if (reportId) {
        await shareService.revokeSharedReport({ projectId: id, userId, reportId });
    } else {
        await supabase
            .from('shared_reports')
            .update({ revoked_at: new Date().toISOString() })
            .eq('project_id', id)
            .is('revoked_at', null);
    }

    await supabase
        .from('projects')
        .update({ share_token: null })
        .eq('id', id)
        .eq('user_id', userId);

    // Emit usage update
    if (global.io) {
        const updatedUsage = await usageService.calculateUsage(userId);
        global.io.to(`user_${userId}`).emit('usage_update', updatedUsage);
    }

    res.json({ success: true });
});

export const getProjectStats = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;

    let projectId = id;

    // If id is not a UUID, resolve it to an ID first
    if (!isUuid(id)) {
        const { data: project } = await supabase
            .from('projects')
            .select('id')
            .eq('name', id)
            .eq('user_id', userId)
            .single();

        if (!project) {
            throw AppError.notFound('Project not found');
        }
        projectId = project.id;
    } else {
        // Verify project ownership even if UUID
        const { data: project } = await supabase
            .from('projects')
            .select('id')
            .eq('id', projectId)
            .eq('user_id', userId)
            .single();

        if (!project) {
            throw AppError.notFound('Project not found');
        }
    }

    // Get total views from counters and reconcile against actual page_views + events
    // if counters is missing or out of sync with persisted telemetry.
    const [{ data: counter }, { count: pageViewsCount }, { count: eventsCount }] = await Promise.all([
        supabase
            .from('counters')
            .select('count')
            .eq('project_id', projectId)
            .single(),
        supabase
            .from('page_views')
            .select('*', { count: 'exact', head: true })
            .eq('project_id', projectId),
        supabase
            .from('events')
            .select('*', { count: 'exact', head: true })
            .eq('project_id', projectId)
    ]);

    const persistedTotal = (pageViewsCount || 0) + (eventsCount || 0);
    const totalViews = Math.max(counter?.count || 0, persistedTotal);

    // Get current month views from usages
    const currentMonth = new Date().toISOString().slice(0, 7);
    const { data: usage } = await supabase
        .from('usages')
        .select('views')
        .eq('project_id', projectId)
        .eq('month', currentMonth)
        .single();

    // Get granular storage and session stats
    const projectUsage = await usageService.calculateProjectUsage(projectId);

    res.json({
        total_views: totalViews,
        current_month_views: Math.max(usage?.views || 0, 0),
        ...projectUsage
    });
});

export const togglePin = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;

    let projectId = id;
    if (!isUuid(id)) {
        const { data: project } = await supabase
            .from('projects')
            .select('id')
            .eq('name', id)
            .eq('user_id', userId)
            .single();

        if (!project) throw AppError.notFound('Project not found');
        projectId = project.id;
    }

    // First get current status
    const { data: project, error: fetchError } = await supabase
        .from('projects')
        .select('is_pinned')
        .eq('id', projectId)
        .eq('user_id', userId)
        .single();

    if (fetchError || !project) {
        throw AppError.notFound('Project not found');
    }

    const { data: updatedProject, error: updateError } = await supabase
        .from('projects')
        .update({ is_pinned: !project.is_pinned })
        .eq('id', projectId)
        .eq('user_id', userId)
        .select()
        .single();

    if (updateError) throw updateError;

    res.json(updatedProject);
});

export const getProjectActivity = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;
    const limit = parseInt(req.query.limit) || 50;

    let projectId = id;
    if (!isUuid(id)) {
        const { data: project } = await supabase
            .from('projects')
            .select('id')
            .eq('name', id)
            .eq('user_id', userId)
            .single();

        if (!project) throw AppError.notFound('Project not found');
        projectId = project.id;
    } else {
        const { data: project } = await supabase
            .from('projects')
            .select('id')
            .eq('id', id)
            .eq('user_id', userId)
            .single();

        if (!project) throw AppError.notFound('Project not found');
        projectId = project.id;
    }

    const { data: activity } = await supabase
        .from('visitors')
        .select('*')
        .eq('project_id', projectId)
        .order('last_seen', { ascending: false })
        .limit(limit);

    const activityList = activity?.map(v => {
        const city = v.city === 'Unknown' ? '' : v.city;
        const country = v.country === 'Unknown' ? '' : v.country;
        const location = [city, country].filter(Boolean).join(', ') || 'Unknown Location';

        let site = 'Unknown Site';
        let path = '/';
        try {
            const url = new URL(v.page_url);
            site = url.hostname;
            path = url.pathname;
        } catch (_e) {
            site = v.page_url || 'Unknown';
        }

        return {
            id: v.id,
            type: 'view',
            location,
            site,
            path,
            timestamp: v.last_seen,
            device: v.device_type
        };
    }) || [];

    res.json(activityList);
});

export const getProjectPages = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;
    const range = req.query.range || '30d';

    let projectId = id;
    if (!isUuid(id)) {
        const { data: project } = await supabase
            .from('projects')
            .select('id')
            .eq('name', id)
            .eq('user_id', userId)
            .single();

        if (!project) throw AppError.notFound('Project not found');
        projectId = project.id;
    } else {
        const { data: project } = await supabase
            .from('projects')
            .select('id')
            .eq('id', id)
            .eq('user_id', userId)
            .single();

        if (!project) throw AppError.notFound('Project not found');
        projectId = project.id;
    }

    let startDate = new Date();
    if (range === '24h') startDate.setHours(startDate.getHours() - 24);
    else if (range === '7d') startDate.setDate(startDate.getDate() - 6);
    else startDate.setDate(startDate.getDate() - 29);
    const startDateStr = startDate.toISOString();

    const { data: pages } = await supabase
        .from('page_views')
        .select('page_url, title')
        .eq('project_id', projectId)
        .gte('created_at', startDateStr);

    const pageMap = {};
    pages?.forEach(p => {
        try {
            const url = new URL(p.page_url);
            const path = url.pathname;
            const key = path;

            if (!pageMap[key]) {
                pageMap[key] = { views: 0, title: p.title || path };
            }
            pageMap[key].views++;
            if (p.title && p.title !== 'Unknown Page') {
                pageMap[key].title = p.title;
            }
        } catch (_e) {
            const key = p.page_url;
            if (!pageMap[key]) {
                pageMap[key] = { views: 0, title: p.title || key };
            }
            pageMap[key].views++;
        }
    });

    const topPages = Object.entries(pageMap)
        .map(([url, data]) => ({ url, views: data.views, title: data.title }))
        .sort((a, b) => b.views - a.views);

    res.json(topPages);
});

export const verifyProjectInstallation = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;

    let query = supabase.from('projects').select('id, name, tracking_id').eq('user_id', userId);
    if (isUuid(id)) {
        query = query.eq('id', id);
    } else if (id.startsWith('trk_')) {
        query = query.eq('tracking_id', id);
    } else {
        query = query.eq('name', id);
    }

    const { data: project } = await query.maybeSingle();
    if (!project) throw AppError.notFound('Project not found');

    const [{ count: viewsCount }, { count: visitorsCount }, { data: lastView }] = await Promise.all([
        supabase.from('page_views').select('*', { count: 'exact', head: true }).eq('project_id', project.id),
        supabase.from('visitors').select('*', { count: 'exact', head: true }).eq('project_id', project.id),
        supabase.from('page_views').select('created_at').eq('project_id', project.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
    ]);

    const totalEvents = (viewsCount || 0) + (visitorsCount || 0);
    const verified = totalEvents > 0;

    res.json({
        verified,
        project: {
            id: project.id,
            name: project.name,
            trackingId: project.tracking_id
        },
        views: viewsCount || 0,
        visitors: visitorsCount || 0,
        lastSeen: lastView?.created_at || null,
        message: verified
            ? 'Project is verified and reporting live analytics.'
            : 'No events received yet. Verify the snippet is added and reload your website.'
    });
});

const SETTINGS_DEFAULTS = {
    tracking_enabled: true,
    anonymize_ip: true,
    respect_dnt: true,
    session_timeout_minutes: 30,
    retention_days: 365
};

async function resolveOwnedProject(id, userId) {
    let query = supabase.from('projects').select('id, name').eq('user_id', userId);
    if (isUuid(id)) {
        query = query.eq('id', id);
    } else if (id.startsWith('trk_')) {
        query = query.eq('tracking_id', id);
    } else {
        query = query.eq('name', id);
    }
    const { data: project } = await query.maybeSingle();
    if (!project) throw AppError.notFound('Project not found');
    return project;
}

export const getProjectSettings = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;

    const project = await resolveOwnedProject(id, userId);

    const { data, error } = await supabase
        .from('project_settings')
        .select('*')
        .eq('project_id', project.id)
        .maybeSingle();

    if (error) throw error;

    res.json({ projectId: project.id, ...SETTINGS_DEFAULTS, ...(data || {}) });
});

export const updateProjectSettings = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;
    const {
        tracking_enabled,
        anonymize_ip,
        respect_dnt,
        session_timeout_minutes,
        retention_days
    } = req.body;

    const project = await resolveOwnedProject(id, userId);

    const updates = { project_id: project.id, updated_at: new Date().toISOString() };
    if (tracking_enabled !== undefined) updates.tracking_enabled = !!tracking_enabled;
    if (anonymize_ip !== undefined) updates.anonymize_ip = !!anonymize_ip;
    if (respect_dnt !== undefined) updates.respect_dnt = !!respect_dnt;

    if (session_timeout_minutes !== undefined) {
        const timeout = Number(session_timeout_minutes);
        if (!Number.isInteger(timeout) || timeout < 1 || timeout > 1440) {
            throw AppError.badRequest('Session timeout must be between 1 and 1440 minutes');
        }
        updates.session_timeout_minutes = timeout;
    }

    if (retention_days !== undefined) {
        const retention = Number(retention_days);
        if (!Number.isInteger(retention) || retention < 1 || retention > 3650) {
            throw AppError.badRequest('Retention must be between 1 and 3650 days');
        }
        updates.retention_days = retention;
    }

    const { data, error } = await supabase
        .from('project_settings')
        .upsert(updates, { onConflict: 'project_id' })
        .select()
        .single();

    if (error) throw error;

    await ActivityLogService.log(
        project.id,
        userId,
        'project.settings_update',
        'Privacy and retention settings were updated',
        'success',
        req.ip
    );

    res.json(data);
});

export const archiveProject = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;
    const archived = req.body?.archived !== undefined ? Boolean(req.body.archived) : true;

    const project = await resolveOwnedProject(id, userId);

    const { data, error } = await supabase
        .from('projects')
        .update({
            archived_at: archived ? new Date().toISOString() : null,
            is_active: !archived
        })
        .eq('id', project.id)
        .eq('user_id', userId)
        .select('*')
        .single();

    if (error) throw error;

    await ActivityLogService.log(
        project.id,
        userId,
        archived ? 'project.archived' : 'project.unarchived',
        `Project "${project.name}" was ${archived ? 'archived' : 'restored'}`,
        'success',
        req.ip
    );

    res.json(data);
});

export const getTrackingIds = asyncHandler(async (req, res) => {
    const project = await resolveAuthorizedProject(req.params.id, req.user.id, 'viewer');
    const state = await trackingIdService.getTrackingIdManagementState(project);
    res.json({
        success: true,
        projectId: project.id,
        trackingId: project.tracking_id,
        ...state,
    });
});

export const regenerateTrackingId = asyncHandler(async (req, res) => {
    const project = await resolveAuthorizedProject(req.params.id, req.user.id, 'admin');
    const result = await trackingIdService.regenerateProjectTrackingId({
        project,
        userId: req.user.id,
        req,
    });
    res.json({
        success: true,
        projectId: project.id,
        ...result,
    });
});

export const revokeTrackingId = asyncHandler(async (req, res) => {
    const project = await resolveAuthorizedProject(req.params.id, req.user.id, 'admin');
    const trackingId = req.body?.trackingId || req.body?.tracking_id;
    const result = await trackingIdService.revokeLegacyTrackingId({
        project,
        trackingId,
        userId: req.user.id,
        req,
    });
    res.json({
        success: true,
        projectId: project.id,
        ...result,
    });
});

export default {
    createProject,
    getProjects,
    getProject,
    deleteProject,
    updateProject,
    archiveProject,
    getShareReport,
    regenerateShareToken,
    revokeShareToken,
    getProjectStats,
    togglePin,
    getProjectActivity,
    getProjectPages,
    verifyProjectInstallation,
    getProjectSettings,
    updateProjectSettings,
    getTrackingIds,
    regenerateTrackingId,
    revokeTrackingId
};