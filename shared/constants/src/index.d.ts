/**
 * TypeScript declarations for `@webpulse/constants`.
 */

export type PlanId = 'nano' | 'lite' | 'pro' | 'max' | 'enterprise';
export type LegacyPlanAlias = 'free' | 'basic' | 'business';
export type AppSurface = 'marketing' | 'v1' | 'v2_beta' | 'alpha';

export interface PlanLimits {
  readonly monthly_events: number;
  readonly projects: number;
  readonly origins_per_project: number;
  readonly team_members: number;
  readonly retention_days: number;
  readonly dashboard_refresh_seconds: number;
  readonly api_requests_per_minute: number;
  readonly ingestion_events_per_second: number;
  readonly ingestion_burst: number;
  readonly shared_reports_per_month: number;
  readonly share_link_expiry_days: number;
  readonly storage_limit_bytes: number;
}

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

export type PlanFeatures = Readonly<Record<PlanFeatureKey, boolean>>;
export type PlanAccess = Readonly<Record<AppSurface, boolean>>;

export interface CommunityEntitlements {
  readonly edition: 'community';
  readonly plan_id: null;
  readonly name: string;
  readonly commercialLimits: false;
  readonly limits: Readonly<Record<keyof PlanLimits, number | null>>;
  readonly features: PlanFeatures;
  readonly access: PlanAccess;
}

export declare const COMMUNITY_ENTITLEMENTS: CommunityEntitlements;

export interface PlanCatalogEntry {
  readonly plan_id: PlanId;
  readonly id: PlanId;
  readonly name: string;
  readonly price: number | 'custom';
  readonly price_inr: number | null;
  readonly price_usd: number | null;
  readonly currency: 'INR' | 'USD';
  readonly billing_interval: 'monthly' | 'custom';
  readonly interval: 'month';
  readonly description: string;
  readonly buttonText: string;
  readonly popular?: boolean;
  readonly limits: PlanLimits;
  readonly features: PlanFeatures;
  readonly access: PlanAccess;
  readonly displayFeatures: readonly string[];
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
  limits: Record<keyof PlanLimits, number>;
  features: Record<PlanFeatureKey, boolean>;
  access: Record<AppSurface, boolean>;
}

export interface PublicPlanSummary {
  id: PlanId;
  plan_id: PlanId;
  name: string;
  price: number | 'custom';
  price_usd: number | 'custom' | null;
  price_inr: number | 'custom' | null;
  currency: 'INR' | 'USD';
  interval: 'month';
  billing_interval: 'monthly' | 'custom';
  description: string;
  features: string[];
  entitlements: Record<PlanFeatureKey, boolean>;
  access: Record<AppSurface, boolean>;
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

export declare const LEGACY_PLAN_ALIASES: Readonly<Record<LegacyPlanAlias, PlanId>>;
export declare const PLAN_ALIASES: Readonly<Record<LegacyPlanAlias, PlanId>>;
export declare const PLANS: Readonly<Record<PlanId, PlanCatalogEntry>>;
export declare const PLAN_ORDER: readonly PlanId[];
export declare const PLAN_TIER_IDS: readonly PlanId[];

export declare function normalizePlanId(planId?: string | null): PlanId;
export declare function getPlanConfig(planId?: string | null): PlanCatalogEntry;
export declare function getPlanLimits(planId?: string | null): NormalizedPlanLimits;
export declare function hasFeature(planId: string | null | undefined, featureKey: PlanFeatureKey): boolean;
export declare function hasSurfaceAccess(planId: string | null | undefined, surfaceKey: AppSurface): boolean;
export declare function listPublicPlans(): PublicPlanSummary[];

export declare const ROOT_DOMAIN: 'webpulseanalytics.tech';

export declare const CANONICAL_DOMAINS: Readonly<{
  MARKETING: 'https://webpulseanalytics.tech';
  MARKETING_WWW: 'https://www.webpulseanalytics.tech';
  APP_V1: 'https://app.webpulseanalytics.tech';
  APP_V2_BETA: 'https://beta.webpulseanalytics.tech';
  API: 'https://api.webpulseanalytics.tech';
  CDN: 'https://cdn.webpulseanalytics.tech';
  CDN_TRACKER_URL: 'https://cdn.webpulseanalytics.tech/tracker.js';
}>;

export declare const DEFAULT_DEV_PORTS: Readonly<{
  V1: 5173;
  MARKETING: 5174;
  V2: 5175;
  V1_PREVIEW: 4173;
  MARKETING_PREVIEW: 4174;
  V2_PREVIEW: 4175;
  API: 3000;
}>;

export declare const DEFAULT_DEV_URLS: Readonly<{
  MARKETING: string;
  APP_V1: string;
  APP_V2_BETA: string;
  API: string;
}>;

export declare const PRODUCTION_ORIGINS: readonly string[];
export declare const DEVELOPMENT_ORIGINS: readonly string[];
export declare const TRUSTED_HOSTS_LIST: readonly string[];
export declare const TRUSTED_HOSTS: Set<string>;

export declare const API_PREFIX: '/api';
export declare const API_V1_PREFIX: '/api/v1';

export declare const TRACKING_ROUTES: Readonly<{
  V1_BASE: '/api/v1/track';
  V1_SCRIPT: '/api/v1/track/script.js';
  V1_TRACKER_JS: '/api/v1/track/tracker.js';
  V1_SITE_SCRIPT: '/api/v1/track/:siteId/script.js';
  V1_EVENTS: '/api/v1/track/events';
  V1_SITE: '/api/v1/track/:siteId';
  ANALYTICS_COUNT: '/api/v1/analytics/count';
  LEGACY_BASE: '/api/track';
  LEGACY_SCRIPT: '/api/track/script.js';
  LEGACY_TRACKER_JS: '/api/track/tracker.js';
  LEGACY_SITE_SCRIPT: '/api/track/:siteId/script.js';
  LEGACY_EVENTS: '/api/track/events';
  LEGACY_SITE: '/api/track/:siteId';
}>;

export declare const PUBLIC_TRACKING_PATH_PREFIXES: readonly string[];

export declare const API_ROUTES: Readonly<{
  AUTH: Readonly<{
    BASE: string;
    LOGIN: string;
    REGISTER: string;
    LOGOUT: string;
    SESSION: string;
    ME: string;
    VERIFY_EMAIL: string;
    RESEND_VERIFICATION: string;
    FORGOT_PASSWORD: string;
    RESET_PASSWORD: string;
    GOOGLE_LOGIN: string;
    SURFACE_ACCESS: string;
  }>;
  PROJECTS: string;
  ANALYTICS: string;
  USAGE: string;
  PLANS: string;
  PAYMENT: string;
  USER: string;
  NOTIFICATIONS: string;
  ACTIVITY: string;
  AUDIT_LOGS: string;
  ALPHA: string;
  META: string;
}>;

export declare const TRACKING_ID_PREFIX: 'trk_';
export declare const API_KEY_PREFIX: 'wpk_';
export declare const WEBHOOK_SECRET_PREFIX: 'whsec_';
export declare const MAX_LEGACY_TRACKING_IDS: number;
export declare const ALLOWED_TRACK_SITE_VALUES: readonly ['auto'];
export declare const UUID_REGEX: RegExp;
export declare const TRACKING_ID_REGEX: RegExp;
export declare const SECRET_API_KEY_REGEX: RegExp;
export declare const SAFE_API_KEY_REGEX: RegExp;
