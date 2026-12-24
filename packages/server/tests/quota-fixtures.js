import { randomUUID } from 'node:crypto';
import { getPlanConfig } from '@webpulse/constants';

export function projectRpc(tables, args) {
  const {
    p_user_id: user_id,
    p_name: name,
    p_tracking_id: tracking_id,
    p_allowed_origins: allowed_origins,
  } = args;
  const user = tables.users.find((u) => u.id === user_id);
  const limit = args.p_enforce_quota
    ? (user.custom_limits?.projects ?? getPlanConfig(user.plan).limits.projects)
    : null;
  const owned = tables.projects.filter((p) => (p.owner_id || p.user_id) === user_id);
  if (owned.some((p) => p.name === name)) return { data: { allowed: false, code: 'DUPLICATE_PROJECT_NAME' } };
  if (limit != null && owned.length >= limit) {
    return { data: { allowed: false, code: 'PROJECT_LIMIT_REACHED', limit, plan: user.plan } };
  }
  const id = randomUUID();
  const project = {
    id,
    user_id,
    owner_id: user_id,
    name,
    tracking_id,
    allowed_origins,
    description: args.p_description,
  };
  tables.projects.push(project);
  (tables.project_members ??= []).push({ project_id: id, user_id, role: 'owner', status: 'active' });
  (tables.counters ??= []).push({ project_id: id, count: 0 });
  (tables.project_settings ??= []).push({ project_id: id });
  (tables.project_tracking_ids ??= []).push({ project_id: id, tracking_id, is_primary: true, status: 'active' });
  for (const origin of allowed_origins?.split(',') ?? []) {
    (tables.project_origins ??= []).push({ project_id: id, origin, status: 'pending' });
  }
  return { data: { allowed: true, project, limit } };
}

export function eventRpc(tables, args) {
  const { p_project_id: project_id, p_month: month, p_event_id: event_id } = args;
  const ids = tables.projects.filter((p) => (p.owner_id || p.user_id) === args.p_user_id).map((p) => p.id);
  const rows = tables.usages.filter((u) => ids.includes(u.project_id) && u.month === month);
  const total = rows.reduce((sum, u) => sum + u.views, 0);
  const events = (tables.ingested_events ??= []);
  const duplicate = Boolean(
    event_id && events.some((e) => e.project_id === project_id && e.event_id === event_id),
  );
  const allowed = duplicate || !args.p_enforce_limit || total < args.p_limit;
  if (allowed && !duplicate) {
    if (event_id) events.push({ project_id, month, event_id });
    const row = rows.find((r) => r.project_id === project_id);
    if (row) row.views++;
    else tables.usages.push({ project_id, month, views: 1 });
  }
  return { data: { allowed, duplicate, current_total: total + Number(allowed && !duplicate) } };
}

export function hitRpc(tables, args) {
  const response = eventRpc(tables, args);
  if (response.data.duplicate || !response.data.allowed) return response;
  const { visitor, path, type, title, eventName, eventCategory, properties, utmSource, utmMedium, utmCampaign } =
    args.p_hit;
  const { project_id, user_id, session_id, page_url, referrer } = visitor;
  const stored = { id: randomUUID(), ...visitor, created_at: new Date().toISOString() };
  tables.visitors.push(stored);
  const session = {
    id: randomUUID(),
    visitor_id: stored.id,
    session_id,
    project_id,
    utm_source: utmSource,
    utm_medium: utmMedium,
    utm_campaign: utmCampaign,
    started_at: stored.created_at,
    last_activity_at: stored.created_at,
  };
  tables.sessions.push(session);
  const common = {
    id: randomUUID(),
    project_id,
    visitor_id: stored.id,
    session_id: session.id,
    created_at: stored.created_at,
  };
  if (type === 'pageview') {
    tables.page_views.push({ ...common, user_id, page_url, referrer, path, title, viewed_at: stored.created_at });
  } else {
    tables.events.push({
      ...common,
      event_name: eventName,
      event_category: eventCategory,
      properties,
      page_path: path,
      occurred_at: stored.created_at,
    });
  }
  const counter = tables.counters.find((r) => r.project_id === project_id);
  if (counter) counter.count++;
  else tables.counters.push({ project_id, count: 1 });
  return { data: { ...response.data, visitor: stored, new_session: true } };
}

export function listRpc(tables, { p_user }) {
  return { data: tables.projects.flatMap((project) => {
    const isOwner = [project.user_id, project.owner_id].includes(p_user);
    const member = tables.project_members?.find((m) => m.project_id === project.id &&
      m.user_id === p_user && m.status === 'active' && ['viewer','analyst','editor','admin'].includes(m.role));
    if (!isOwner && !member) return [];
    const { id, name, tracking_id, created_at } = project;
    return [{ id, name, tracking_id, created_at, isOwner, ...(isOwner ? { user_id: project.user_id, owner_id: project.owner_id } : {}), memberRole: isOwner ? 'owner' : member.role }];
  }) };
}
