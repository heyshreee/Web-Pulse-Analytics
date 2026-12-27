import { readAlphaFeatures } from './alpha.controller.js';
import { dashboardUsage } from '../services/usage.service.js';
import { isAllowedOrigin } from '../config/origins.js';
import supabase from '../config/supabase.js';
import { env } from '../config/env.js';
import { policyFor } from '../services/entitlementPolicy.js';
import { dashboardActivity } from '../services/dashboardActivity.js';
import { createRanges } from '../services/dashboardRanges.js';
import { listAccessibleProjects } from '../utils/projectAuth.js';
import asyncHandler from '../utils/asyncHandler.js';
import AppError from '../errors/AppError.js';

function checked(result) {
  if (result.error) throw new AppError(503, 'Dashboard data unavailable', 'DASHBOARD_UNAVAILABLE');
  return result;
}

// Respect the PostgREST row cap. A truncated page is never a complete total.
async function scan(query, consume) {
  let cursor;
  for (;;) {
    const page = query().order('id').limit(1000);
    const { data } = checked(await (cursor == null ? page : page.gt('id', cursor)));
    for (const row of data) consume(row);
    if (data.length < 1000) return;
    cursor = data.at(-1).id;
  }
}

export const dashboardRanges = asyncHandler(async (req, res) => {
  const now = Date.now();
  const asOf = new Date(now).toISOString();
  const userId = req.user.id;
  const offset = req.query.offset ?? '0';
  if (typeof offset !== 'string' || !/^-?\d{1,3}$/.test(offset) || Number(offset) < -720 || Number(offset) > 840) {
    throw new AppError(400, 'Invalid time zone offset', 'INVALID_OFFSET');
  }
  const ranges = createRanges(now, Number(offset));
  const { plan_id: plan, access, features } = policyFor(req.user);
  const initial = req.query.initial === '1';
  const advanced = initial && (!env.cloudMode || ['max', 'enterprise'].includes(plan));
  const organization = !env.cloudMode || features.organization_analytics;
  const owner = (table, columns, options) =>
    supabase.from(table).select(columns, options).eq('user_id', userId);
  const windowed = (query, field) => query.gte(field, ranges.since).lte(field, asOf);
  const timings = [];
  async function timed(name, work) {
    const start = performance.now();
    const value = await work;
    timings.push(name + ';dur=' + Math.round(performance.now() - start));
    return value;
  }

  const accessible = listAccessibleProjects(userId);
  async function projectEvents() {
    const projects = await accessible;
    const owned = projects.filter(p => p.isOwner).map(p => p.id);
    const shared = organization ? projects.filter(p => !p.isOwner).map(p => p.id) : [];
    const jobs = [];
    for (const ids of [owned, shared]) {
      for (let i = 0; i < ids.length; i += 100) {
        const batch = ids.slice(i, i + 100);
        jobs.push(scan(() => windowed(supabase.from('events').select('id, occurred_at')
          .in('project_id', batch), 'occurred_at'), ids === owned ? ranges.event : ranges.shared));
        if (ids === shared) {
          jobs.push(scan(() => windowed(supabase.from('page_views').select('id, created_at')
            .in('project_id', batch), 'created_at'), ranges.shared));
        }
      }
    }
    await Promise.all(jobs);
    return projects;
  }

  async function activity() {
    const { data } = checked(await windowed(owner('page_views',
      'id, page_url, title, created_at, visitors(ip_address, device_type, browser, os, city, country)'),
    'created_at').order('created_at', { ascending: false }).limit(20));
    return dashboardActivity(data, !env.cloudMode || features.globe_analyze);
  }

  async function extras() {
    if (!advanced) return {};
    const [alpha, audit] = await Promise.all([
      !env.cloudMode || access.alpha
        ? readAlphaFeatures(req).catch(() => null) : null,
      !env.cloudMode || features.advanced_audit_logs
        ? owner('audit_logs', 'id, action, created_at').order('created_at', { ascending: false }).limit(3)
        : null,
    ]);
    return { alpha: alpha?.features ?? null, audit: audit && !audit.error ? audit.data : null };
  }

  const [projects, recent, live, usage, panels] = await Promise.all([
    timed('projects-events', projectEvents()),
    timed('activity', activity()),
    timed('active', owner('visitors', 'id', { count: 'exact', head: true })
      .eq('is_active', true).gte('last_seen', new Date(now - 300000).toISOString()).lte('last_seen', asOf)),
    initial ? timed('usage', dashboardUsage(req.user, accessible, new Date(now))) : null,
    extras(),
    timed('views', scan(() => windowed(owner('page_views',
      'id, created_at, visitor_id, session_id'), 'created_at'), ranges.view)),
    timed('sources', scan(() => windowed(owner('visitors',
      'id, last_seen, referrer, country'), 'last_seen'), ranges.visitor)),
  ]);
  res.setHeader('Cache-Control', 'private, no-store');
  res.append('Server-Timing', timings.join(', '));
  if (req.headers.origin && isAllowedOrigin(req.headers.origin)) {
    res.setHeader('Timing-Allow-Origin', req.headers.origin);
  }
  const startup = initial ? { user: req.user, usage, ...panels } : {};
  res.json({ ...startup, asOf, projects, realTimeVisitors: checked(live).count, ranges: ranges.finish(recent, organization) });
});
