/**
 * Runtime entry and JSDoc contract anchors for `@webpulse/types`.
 *
 * TypeScript consumers receive full static types from `./index.d.ts` and
 * `./database.d.ts`; pure JS consumers may import `SUPABASE_TABLE_NAMES` or
 * reference JSDoc `@typedef` types from `@webpulse/types`.
 */

/** @typedef {import('./index.d.ts').Database} Database */
/** @typedef {import('./index.d.ts').PlanId} PlanId */
/** @typedef {import('./index.d.ts').PlanCatalogEntry} PlanCatalogEntry */
/** @typedef {import('./index.d.ts').ApiSuccess} ApiSuccess */
/** @typedef {import('./index.d.ts').ApiError} ApiError */
/** @typedef {import('./index.d.ts').TrackingEventPayload} TrackingEventPayload */

export const TYPES_PACKAGE_NAME = '@webpulse/types';

export const SUPABASE_TABLE_NAMES = Object.freeze([
  'activity_logs',
  'alert_events',
  'alerts',
  'alpha_feature_usage',
  'analytics_daily',
  'api_keys',
  'audit_logs',
  'counters',
  'custom_dashboards',
  'events',
  'ingested_events',
  'notifications',
  'organization_members',
  'organization_projects',
  'organizations',
  'page_views',
  'payments',
  'plans',
  'platform_alert_outbox',
  'platform_alert_state',
  'platform_daily_checks',
  'platform_daily_config',
  'platform_daily_runs',
  'platform_daily_services',
  'profiles',
  'project_invitations',
  'project_members',
  'project_origins',
  'project_settings',
  'project_tracking_ids',
  'projects',
  'scheduled_reports',
  'sessions',
  'shared_reports',
  'status_hourly_aggregates',
  'status_daily_aggregates',
  'status_jobs',
  'status_checks',
  'status_components',
  'status_incident_components',
  'status_incident_updates',
  'status_incidents',
  'status_maintenance',
  'status_maintenance_components',
  'status_monitors',
  'status_pages',
  'usages',
  'user_sessions',
  'users',
  'visitors',
  'webhook_deliveries',
  'webhooks',
]);
