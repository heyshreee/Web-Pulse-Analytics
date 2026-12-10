-- ============================================================================
-- WebPulse Analytics — Local / Development Seed Data
-- ============================================================================
-- WARNING: LOCAL / DEVELOPMENT USE ONLY (`supabase db reset`).
-- NEVER execute this file against production or staging databases!
--
-- Strictly idempotent (`ON CONFLICT (id) DO NOTHING`) so existing rows or
-- production customizations are never overwritten.
-- Values are aligned with `packages/server/src/config/plans.js`.
-- ============================================================================

INSERT INTO public.plans (
    id, name, price_inr, price_usd, monthly_events, max_projects, storage_limit,
    retention_days, allowed_origins, refresh_rate, live_logs, email_integrity, share_report,
    team_members_limit, share_reports_limit, share_link_expiry_days,
    api_requests_per_minute, ingestion_events_per_second, ingestion_burst,
    description, features, limits, entitlements, access
) VALUES
(
  'nano', 'Nano', 0, 0, 10000, 1, 1073741824,
  7, 3, 60, false, false, 1,
  1, 1, 7, 30, 10, 20,
  'Entry-level privacy-first analytics for personal websites and testing.',
  '["1 Project", "Up to 3 Verified Origins", "10,000 events/mo", "7-day raw event retention", "60 sec refresh", "1 Shared report/mo (7d expiry)", "Basic API access"]'::jsonb,
  '{"monthly_events":10000,"projects":1,"origins_per_project":3,"team_members":1,"retention_days":7,"dashboard_refresh_seconds":60,"api_requests_per_minute":30,"ingestion_events_per_second":10,"ingestion_burst":20,"shared_reports_per_month":1,"share_link_expiry_days":7}'::jsonb,
  '{"basic_analytics":true,"visitor_analytics":true,"traffic_sources":true,"country_statistics":true,"device_analytics":true,"custom_events":true,"basic_rest_api":true,"domain_verification":true,"origin_protection":true,"security_notifications":true,"limited_report_sharing":true,"globe_analyze":false,"advanced_geo_analytics":false,"heatmaps":false,"real_time_analytics":false,"live_visitor_logs":false,"advanced_filters":false,"csv_export":false,"pdf_export":false,"scheduled_reports":false,"custom_dashboards":false,"team_collaboration":false,"webhooks":false,"v2_beta":false,"alpha_access":false,"email_integrity":false}'::jsonb,
  '{"marketing":true,"v1":true,"v2_beta":false,"alpha":false}'::jsonb
),
(
  'lite', 'Lite', 199, 2.49, 100000, 3, 5368709120,
  30, 10, 30, false, false, 10,
  3, 10, 30, 60, 30, 60,
  'Affordable analytics for individual developers and small websites.',
  '["3 Projects", "Up to 10 Verified Origins per project", "100,000 events/mo (shared)", "30-day data retention & 30s refresh", "Globe Analyze & Advanced Filters", "CSV & PDF analytics exports", "Up to 3 team members & 10 shared reports/mo"]'::jsonb,
  '{"monthly_events":100000,"projects":3,"origins_per_project":10,"team_members":3,"retention_days":30,"dashboard_refresh_seconds":30,"api_requests_per_minute":60,"ingestion_events_per_second":30,"ingestion_burst":60,"shared_reports_per_month":10,"share_link_expiry_days":30}'::jsonb,
  '{"basic_analytics":true,"visitor_analytics":true,"traffic_sources":true,"country_statistics":true,"device_analytics":true,"custom_events":true,"basic_rest_api":true,"domain_verification":true,"origin_protection":true,"security_notifications":true,"limited_report_sharing":true,"globe_analyze":true,"advanced_geo_analytics":true,"heatmaps":false,"real_time_analytics":false,"live_visitor_logs":false,"advanced_filters":true,"csv_export":true,"pdf_export":true,"scheduled_reports":false,"custom_dashboards":false,"team_collaboration":true,"webhooks":false,"v2_beta":false,"alpha_access":false,"email_integrity":false}'::jsonb,
  '{"marketing":true,"v1":true,"v2_beta":false,"alpha":false}'::jsonb
),
(
  'pro', 'Pro', 699, 8.99, 1000000, 10, 21474836480,
  90, 10, 5, true, true, 25,
  3, 25, 90, 600, 100, 200,
  'Advanced analytics, API access, team collaboration, and V2 beta access.',
  '["10 Projects", "10 Verified Origins", "1,000,000 events/mo", "90-day data retention", "5 sec refresh", "3 Team members", "Live event logs", "Globe Analyze & full API", "CSV & PDF exports", "V2 Beta access"]'::jsonb,
  '{"monthly_events":1000000,"projects":10,"origins_per_project":10,"team_members":3,"retention_days":90,"dashboard_refresh_seconds":5,"api_requests_per_minute":600,"ingestion_events_per_second":100,"ingestion_burst":200,"shared_reports_per_month":25,"share_link_expiry_days":90}'::jsonb,
  '{"basic_analytics":true,"visitor_analytics":true,"traffic_sources":true,"country_statistics":true,"device_analytics":true,"custom_events":true,"basic_rest_api":true,"domain_verification":true,"origin_protection":true,"security_notifications":true,"limited_report_sharing":true,"globe_analyze":true,"advanced_geo_analytics":true,"heatmaps":true,"real_time_analytics":true,"live_visitor_logs":true,"advanced_filters":true,"csv_export":true,"pdf_export":true,"scheduled_reports":true,"custom_dashboards":false,"team_collaboration":true,"webhooks":true,"v2_beta":true,"alpha_access":false,"email_integrity":true}'::jsonb,
  '{"marketing":true,"v1":true,"v2_beta":true,"alpha":false}'::jsonb
),
(
  'max', 'Max', 1999, 24.99, 2000000, 25, 107374182400,
  365, 50, 5, true, true, 500,
  25, 500, 365, 300, 250, 500,
  'Full analytics capabilities, beta and invitation-only alpha access.',
  '["25 Projects", "50 Verified Origins per project", "2,000,000 events/mo (shared)", "Up to 365-day data retention", "5 sec refresh", "25 Team members (Owner/Admin/Analyst/Viewer)", "500 shared reports/mo (up to 365d expiry)", "Organization analytics, Audit logs & Webhooks", "V2 Beta & Alpha access"]'::jsonb,
  '{"monthly_events":2000000,"projects":25,"origins_per_project":50,"team_members":25,"retention_days":365,"dashboard_refresh_seconds":5,"api_requests_per_minute":300,"ingestion_events_per_second":250,"ingestion_burst":500,"shared_reports_per_month":500,"share_link_expiry_days":365}'::jsonb,
  '{"basic_analytics":true,"visitor_analytics":true,"traffic_sources":true,"country_statistics":true,"device_analytics":true,"custom_events":true,"basic_rest_api":true,"domain_verification":true,"origin_protection":true,"security_notifications":true,"limited_report_sharing":true,"globe_analyze":true,"advanced_geo_analytics":true,"heatmaps":true,"real_time_analytics":true,"live_visitor_logs":true,"advanced_filters":true,"csv_export":true,"pdf_export":true,"scheduled_reports":true,"custom_dashboards":true,"team_collaboration":true,"webhooks":true,"v2_beta":true,"alpha_access":true,"email_integrity":true}'::jsonb,
  '{"marketing":true,"v1":true,"v2_beta":true,"alpha":true}'::jsonb
),
(
  'enterprise', 'Enterprise', 0, 0, 50000000, 500, 536870912000,
  730, 100, 1, true, true, 500,
  100, 500, 730, 6000, 1000, 2000,
  'For companies requiring custom capacity, security and support.',
  '["Negotiated event capacity", "Custom projects & domains", "Custom data retention", "Dedicated dashboard refresh", "Role-based access & SSO", "Priority support & SLA"]'::jsonb,
  '{"monthly_events":50000000,"projects":500,"origins_per_project":100,"team_members":100,"retention_days":730,"dashboard_refresh_seconds":1,"api_requests_per_minute":6000,"ingestion_events_per_second":1000,"ingestion_burst":2000,"shared_reports_per_month":500,"share_link_expiry_days":730}'::jsonb,
  '{"basic_analytics":true,"visitor_analytics":true,"traffic_sources":true,"country_statistics":true,"device_analytics":true,"custom_events":true,"basic_rest_api":true,"domain_verification":true,"origin_protection":true,"security_notifications":true,"limited_report_sharing":true,"globe_analyze":true,"advanced_geo_analytics":true,"heatmaps":true,"real_time_analytics":true,"live_visitor_logs":true,"advanced_filters":true,"csv_export":true,"pdf_export":true,"scheduled_reports":true,"custom_dashboards":true,"team_collaboration":true,"webhooks":true,"v2_beta":true,"alpha_access":true,"email_integrity":true}'::jsonb,
  '{"marketing":true,"v1":true,"v2_beta":true,"alpha":true}'::jsonb
)
ON CONFLICT (id) DO NOTHING;
