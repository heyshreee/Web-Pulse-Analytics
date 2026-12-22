/**
 * Shared TypeScript domain, API, entitlement, and database type contracts
 * for WebPulse Analytics workspaces.
 */

export type {
  Json,
  GenericRelationship,
  Database,
  PublicSchema,
  TableName,
  DbFunctions,
  Tables,
  TablesInsert,
  TablesUpdate,
} from './database.js';

export type PlanId = 'nano' | 'lite' | 'pro' | 'max' | 'enterprise';
export type PlanTierId = PlanId;
export type LegacyPlanAlias = 'free' | 'basic' | 'business';
export type PlanTierInput = PlanId | LegacyPlanAlias | (string & {});

export type AppSurface = 'marketing' | 'v1' | 'v2_beta' | 'alpha';
export type CanonicalAppType = 'v1' | 'v2' | 'beta' | 'marketing' | 'api';
export type BillingInterval = 'monthly' | 'custom';
export type PlanCurrency = 'INR' | 'USD';

export type PlanFeatureKey =
  | 'basic_analytics'
  | 'visitor_analytics'
  | 'traffic_sources'
  | 'country_statistics'
  | 'device_analytics'
  | 'custom_events'
  | 'basic_rest_api'
  | 'domain_verification'
  | 'origin_protection'
  | 'security_notifications'
  | 'limited_report_sharing'
  | 'globe_analyze'
  | 'advanced_geo_analytics'
  | 'heatmaps'
  | 'real_time_analytics'
  | 'live_visitor_logs'
  | 'advanced_filters'
  | 'csv_export'
  | 'pdf_export'
  | 'scheduled_reports'
  | 'custom_dashboards'
  | 'team_collaboration'
  | 'webhooks'
  | 'v2_beta'
  | 'alpha_access'
  | 'email_integrity';

export interface PlanLimits {
  monthly_events: number;
  projects: number;
  origins_per_project: number;
  team_members: number;
  retention_days: number;
  dashboard_refresh_seconds: number;
  api_requests_per_minute: number;
  ingestion_events_per_second: number;
  ingestion_burst: number;
  shared_reports_per_month: number;
  share_link_expiry_days: number;
  storage_limit_bytes: number;
}

export type PlanFeatures = Record<PlanFeatureKey, boolean>;
export type PlanAccess = Record<AppSurface, boolean>;

export interface PlanCatalogEntry {
  plan_id: PlanId;
  id: PlanId;
  name: string;
  price: number | 'custom';
  price_inr: number | null;
  price_usd: number | null;
  currency: PlanCurrency;
  billing_interval: BillingInterval;
  interval: 'month';
  description: string;
  buttonText: string;
  popular?: boolean;
  limits: PlanLimits;
  features: PlanFeatures;
  access: PlanAccess;
  displayFeatures: readonly string[];
}

export interface PublicPlanSummary {
  id: PlanId;
  plan_id: PlanId;
  name: string;
  price: number | 'custom';
  price_usd: number | 'custom' | null;
  price_inr: number | 'custom' | null;
  currency: PlanCurrency;
  interval: 'month';
  billing_interval: BillingInterval;
  description: string;
  features: string[];
  entitlements: PlanFeatures;
  access: PlanAccess;
  buttonText: string;
  popular?: boolean;
  limits: {
    monthlyViews: number | 'custom';
    projectLimit: number | 'custom';
    allowedOriginsLimit: number | 'custom';
    teamMembersLimit: number | 'custom';
    retentionDays: number | 'custom';
    refreshRate: number;
    apiRequestsPerMinute: number | 'custom';
    ingestionEventsPerSecond: number | 'custom';
    ingestionBurst: number | 'custom';
    sharedReportsPerMonth: number | 'custom';
    shareLinkExpiryDays: number | 'custom';
  };
}

export interface NormalizedPlanLimits {
  plan_id: PlanId;
  name: string;
  monthlyViews: number;
  storageLimit: number;
  projectLimit: number;
  allowedOriginsLimit: number;
  teamMembersLimit: number;
  retentionDays: number;
  refreshRate: number;
  apiRequestsPerMinute: number;
  ingestionEventsPerSecond: number;
  ingestionBurst: number;
  share_report: number;
  shareLinkExpiryDays: number;
  liveLogs: boolean;
  emailIntegrity: boolean;
  amount: number | 'custom';
  price_inr: number | null;
  price_usd: number | null;
  limits: PlanLimits;
  features: PlanFeatures;
  access: PlanAccess;
}

export interface UserEntitlements {
  plan_id: PlanId;
  name: string;
  limits: PlanLimits;
  features: PlanFeatures;
  access: PlanAccess;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string | null;
  plan: string;
  normalized_plan: PlanId;
  avatar_url: string | null;
  bio?: string | null;
  timezone?: string | null;
  language?: string | null;
  job_title?: string | null;
  notification_preferences?: Record<string, unknown> | null;
  entitlements: UserEntitlements;
}

export interface SessionStatusResponse {
  authenticated: boolean;
  user: AuthenticatedUser | null;
}

export interface SurfaceAccessResponse {
  plan: PlanId;
  surface: AppSurface | string;
  allowed: boolean;
  access: PlanAccess;
  features: Partial<PlanFeatures>;
  limits: Partial<PlanLimits>;
  upgradeRequired: boolean;
}

export type ProjectMemberRole = 'owner' | 'admin' | 'editor' | 'analyst' | 'viewer';
export type ProjectOriginStatus = 'pending' | 'verified' | 'blocked';
export type OriginVerificationMethod = 'dns_txt' | 'file' | 'legacy_migration';

export interface OriginVerificationInstructions {
  dns_txt: {
    type: 'TXT';
    host: string;
    value: string;
  };
  file: {
    url: string;
    content: string;
  };
}

export interface ProjectOriginRecord {
  id: string;
  project_id: string;
  origin: string;
  hostname: string;
  status: ProjectOriginStatus;
  verification_method: OriginVerificationMethod | null;
  verification_token: string | null;
  verified_at: string | null;
  blocked_at: string | null;
  last_checked_at?: string | null;
  dns_missing_since?: string | null;
  dns_next_check_at?: string;
  dns_enforced?: boolean;
  created_at?: string;
  updated_at?: string;
  instructions?: OriginVerificationInstructions;
}

export interface ApiSuccess<T = unknown> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiError {
  success: false;
  error: string;
  code?: string;
  details?: unknown;
}

export type ApiResponse<T = unknown> = ApiSuccess<T> | ApiError;

export type TrackingEventType = 'pageview' | 'event';

export interface TrackingEventPayload {
  event?: string;
  type?: TrackingEventType;
  tracking_id?: string;
  trackingId?: string;
  apiKey?: string;
  event_id?: string;
  eventId?: string;
  url?: string;
  pageUrl?: string;
  path?: string;
  title?: string;
  referrer?: string;
  userAgent?: string;
  session_id?: string;
  sessionId?: string;
  category?: string;
  properties?: Record<string, unknown>;
  timestamp?: number;
  [key: string]: unknown;
}

export interface TrackEventResponse {
  success: boolean;
  event?: string;
  type?: TrackingEventType;
  bot?: boolean;
  ignored?: 'DUPLICATE_EVENT_ID' | 'DUPLICATE_HIT' | (string & {});
  count?: number;
}

export interface UsageSummary {
  totalViews: number;
  monthlyLimit: number;
  monthlyViews: number;
  usagePercent: number;
  quotaExceeded: boolean;
  billingMonth: string;
  resetDate: string;
  storageUsed: number;
  storageLimit: number;
  storageBreakdown: {
    visitors: number;
    pageViews: number;
  };
  plan: PlanId;
  projectLimit: number;
  liveLogs: boolean;
  emailIntegrity: boolean;
  allowedOriginsLimit: number;
  teamMembersLimit: number;
  retentionDays: number;
  refreshRate: number;
  apiRequestsPerMinute: number;
  ingestionEventsPerSecond: number;
  ingestionBurst: number;
  share_report: {
    used: number;
    limit: number;
    remaining: number;
    expiryDays: number;
  };
  limits: PlanLimits;
  features: PlanFeatures;
  access: PlanAccess;
  projectCount: number;
}

export type TrackingSnippetType =
  | 'vanilla'
  | 'vanilla-count'
  | 'html'
  | 'cdn'
  | 'api'
  | 'react'
  | 'react-footer'
  | 'nextjs'
  | 'vue'
  | 'node'
  | 'php'
  | 'python'
  | 'curl';

export interface TrackingSnippets {
  vanilla: string;
  'vanilla-count': string;
  html: string;
  cdn: string;
  api: string;
  react: string;
  'react-footer': string;
  nextjs: string;
  vue: string;
  node: string;
  php: string;
  python: string;
  curl: string;
}

export declare const TYPES_PACKAGE_NAME: '@webpulse/types';
export declare const SUPABASE_TABLE_NAMES: readonly [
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
];
