/**
 * Supabase PostgreSQL Database schema definitions for WebPulse Analytics.
 *
 * Reconciles repository migrations (`supabase/migrations/*`), live production
 * columns (e.g., `projects.is_pinned`, `projects.timezone`, `projects.notifications`,
 * `notifications.is_read`, `usages.month`/`views`), and server controller/service
 * column usage (`packages/server/src/*`).
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface GenericRelationship {
  foreignKeyName: string;
  columns: string[];
  isOneToOne?: boolean;
  referencedRelation: string;
  referencedColumns: string[];
}

export interface CaptureReconciliation {
  provider_payment_id: string;
  provider_order_id: string;
  amount_paise: number;
  currency: 'INR';
  state: 'retry' | 'review' | 'settled' | 'refunded';
  reason: string | null;
  attempts: number;
  refund_reference: string | null;
  created_at: string;
  updated_at: string;
}

export interface Database {
  public: {
    Tables: {
      platform_daily_config: {
        Row: {
          id: number;
          enabled: boolean;
          max_monthly_runs: number;
          max_daily_emails: number;
          max_monthly_emails: number;
          pause_reason: string | null;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      platform_daily_services: {
        Row: {
          id: string;
          name: string;
          enabled: boolean;
          enrolled_date: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      platform_daily_runs: {
        Row: {
          check_date: string;
          scheduled_at: string;
          state: 'running' | 'completed' | 'failed' | 'overdue' | 'skipped';
          lease_token: string | null;
          lease_until: string | null;
          attempts: number;
          started_at: string;
          finished_at: string | null;
          summary_code: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      platform_daily_checks: {
        Row: {
          service_id: string;
          check_date: string;
          scheduled_at: string;
          observed_at: string;
          outcome: 'operational' | 'failed' | 'unknown' | 'maintenance';
          reason_code: string | null;
          http_code: number | null;
          latency_ms: number | null;
          attempt_count: number;
          maintenance: boolean;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      platform_alert_state: {
        Row: {
          service_id: string;
          last_state: 'unknown' | 'operational' | 'failed';
          alert_open: boolean;
          opened_date: string | null;
          opened_at: string | null;
          last_observed_date: string | null;
          last_observed_at: string | null;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      platform_alert_outbox: {
        Row: {
          id: string;
          service_id: string;
          check_date: string;
          transition: 'failure' | 'recovery';
          channel: 'email';
          recipient: 'alerts@webpulseanalytics.tech';
          observed_at: string;
          reason_code: string | null;
          state: 'pending' | 'sending' | 'retry' | 'delivered' | 'failed' | 'review';
          attempts: number;
          last_attempt_at: string | null;
          next_attempt: string;
          lease_token: string | null;
          lease_until: string | null;
          outcome: 'accepted' | 'temporary' | 'rejected' | 'uncertain' | null;
          provider_message_id: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      status_domains: {
        Row: { page_id: string; hostname: string; challenge: string; challenge_until: string; verified_until: string | null };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      status_subscribers: {
        Row: {
          id: string; page_id: string; channel: 'email' | 'webhook'; address_key: string;
          masked: string; envelope: string; generation: string; verify_digest: string | null; consent_slug: string | null;
          unsubscribe_digest: string | null; requested_at: string; expires_at: string | null;
          verified_at: string | null; revoked_at: string | null; maintenance: boolean; updates: boolean;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      status_notifications: {
        Row: {
          id: string; page_id: string; subscriber_id: string; generation: string; channel: 'email' | 'webhook';
          event_key: string; kind: 'confirmation' | 'opened' | 'update' | 'recovery' | 'maintenance' | 'postmortem';
          source_id: string; sequence: number | null; revision: string; created_at: string;
          state: 'pending' | 'sending' | 'retry' | 'delivered' | 'failed' | 'review' | 'cancelled';
          attempts: number; next_attempt: string; lease_token: string | null; lease_until: string | null;
          outcome: 'accepted' | 'temporary' | 'rejected' | 'uncertain' | 'withdrawn' | 'expired' | null;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      status_hourly_aggregates: {
        Row: {
          monitor_id: string; bucket: string; successes: number; completed: number;
          adjusted_successes: number; adjusted_completed: number; missing: number;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      status_daily_aggregates: {
        Row: {
          monitor_id: string; bucket: string; successes: number; completed: number;
          adjusted_successes: number; adjusted_completed: number; missing: number;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      status_jobs: {
        Row: {
          regional_first: string | null; regional_taken: boolean;
          id: string; monitor_id: string; version: number; organization_id: string; hostname: string;
          scheduled_at: string; deadline: string; available_at: string; attempts: number;
          lease_until: string | null; lease_token: string | null;
          authorized: boolean;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      status_checks: {
        Row: {
          id: string; monitor_id: string; scheduled_at: string; observed_at: string;
          monitor_version: number; interval_seconds: 30 | 60 | 300;
          outcome: 'ok' | 'unexpected_code' | 'timeout' | 'connection' | 'tls' | 'oversize' | 'unverified' | 'blocked' | 'dns' | 'worker' | 'missed';
          http_code: number | null; latency_ms: number | null; maintenance: boolean; slots: number;
          regions: {primary:string;peer:string} | null;
          aggregated: boolean;
        };
        Insert: never;
        Update: never;
        Relationships: GenericRelationship[];
      };
      status_pages: {
        Row: {
          id: string; organization_id: string; name: string; slug: string; color: string | null;
          published: boolean; revision: number; created_at: string; archived_at: string | null;
          monogram: string | null;
          subscriptions: boolean;
        };
        Insert: Pick<Database['public']['Tables']['status_pages']['Row'], 'organization_id' | 'name' | 'slug'> & Partial<Database['public']['Tables']['status_pages']['Row']>;
        Update: Partial<Database['public']['Tables']['status_pages']['Row']>;
        Relationships: [{
          foreignKeyName: 'status_pages_organization_id_fkey';
          columns: ['organization_id'];
          referencedRelation: 'organizations';
          referencedColumns: ['id'];
        }];
      };
      status_components: {
        Row: {
          id: string; page_id: string; name: string; position: number; visible: boolean;
        };
        Insert: Pick<Database['public']['Tables']['status_components']['Row'], 'page_id' | 'name'> & Partial<Database['public']['Tables']['status_components']['Row']>;
        Update: Partial<Database['public']['Tables']['status_components']['Row']>;
        Relationships: [{
          foreignKeyName: 'status_components_page_id_fkey';
          columns: ['page_id'];
          referencedRelation: 'status_pages';
          referencedColumns: ['id'];
        }];
      };
      status_monitors: {
        Row: {
          id: string; page_id: string; component_id: string; target_url: string;
          interval_seconds: 30 | 60 | 300; expected_code: number; timeout_ms: number; version: number;
          challenge: string; challenge_expires_at: string; verified_until: string | null; enabled: boolean;
          next_due_at: string; failure_threshold: number; recovery_threshold: number;
          failures: number; recoveries: number;
        };
        Insert: Pick<Database['public']['Tables']['status_monitors']['Row'], 'page_id' | 'component_id' | 'target_url' | 'interval_seconds'> & Partial<Database['public']['Tables']['status_monitors']['Row']>;
        Update: Partial<Database['public']['Tables']['status_monitors']['Row']>;
        Relationships: [{
          foreignKeyName: 'status_monitors_page_id_fkey';
          columns: ['page_id'];
          referencedRelation: 'status_pages';
          referencedColumns: ['id'];
        }, {
          foreignKeyName: 'status_monitors_page_id_component_id_fkey';
          columns: ['page_id','component_id'];
          referencedRelation: 'status_components';
          referencedColumns: ['page_id', 'id'];
        }];
      };
      status_incidents: {
        Row: {
          id: string; page_id: string; title: string; severity: 'minor' | 'major' | 'critical';
          state: 'investigating' | 'identified' | 'monitoring' | 'resolved'; visible: boolean;
          started_at: string; resolved_at: string | null;
          automatic_monitor_id: string | null;
        };
        Insert: Pick<Database['public']['Tables']['status_incidents']['Row'], 'page_id' | 'title' | 'severity'> & Partial<Database['public']['Tables']['status_incidents']['Row']>;
        Update: Partial<Database['public']['Tables']['status_incidents']['Row']>;
        Relationships: [{
          foreignKeyName: 'status_incidents_page_id_fkey';
          columns: ['page_id'];
          referencedRelation: 'status_pages';
          referencedColumns: ['id'];
        }];
      };
      status_incident_updates: {
        Row: {
          incident_id: string; sequence: number; message: string | null;
          internal_note: string | null; visible: boolean; created_at: string; postmortem: boolean;
        };
        Insert: Pick<Database['public']['Tables']['status_incident_updates']['Row'], 'incident_id' | 'sequence'> & Partial<Database['public']['Tables']['status_incident_updates']['Row']>;
        Update: Partial<Database['public']['Tables']['status_incident_updates']['Row']>;
        Relationships: [{
          foreignKeyName: 'status_incident_updates_incident_id_fkey';
          columns: ['incident_id'];
          referencedRelation: 'status_incidents';
          referencedColumns: ['id'];
        }];
      };
      status_maintenance: {
        Row: {
          id: string; page_id: string; title: string; starts_at: string; ends_at: string; visible: boolean;
          declared_at: string;
        };
        Insert: Pick<Database['public']['Tables']['status_maintenance']['Row'], 'page_id' | 'title' | 'starts_at' | 'ends_at'> & Partial<Database['public']['Tables']['status_maintenance']['Row']>;
        Update: Partial<Database['public']['Tables']['status_maintenance']['Row']>;
        Relationships: [{
          foreignKeyName: 'status_maintenance_page_id_fkey';
          columns: ['page_id'];
          referencedRelation: 'status_pages';
          referencedColumns: ['id'];
        }];
      };
      status_incident_components: {
        Row: {
          page_id: string; incident_id: string; component_id: string;
        };
        Insert: Database['public']['Tables']['status_incident_components']['Row'];
        Update: Partial<Database['public']['Tables']['status_incident_components']['Row']>;
        Relationships: [{
          foreignKeyName: 'status_incident_components_page_id_incident_id_fkey';
          columns: ['page_id','incident_id'];
          referencedRelation: 'status_incidents';
          referencedColumns: ['page_id', 'id'];
        }, {
          foreignKeyName: 'status_incident_components_page_id_component_id_fkey';
          columns: ['page_id','component_id'];
          referencedRelation: 'status_components';
          referencedColumns: ['page_id', 'id'];
        }];
      };
      status_maintenance_components: {
        Row: {
          page_id: string; maintenance_id: string; component_id: string;
          declared_at: string;
        };
        Insert: Omit<Database['public']['Tables']['status_maintenance_components']['Row'], 'declared_at'>;
        Update: Partial<Database['public']['Tables']['status_maintenance_components']['Row']>;
        Relationships: [{
          foreignKeyName: 'status_maintenance_components_page_id_maintenance_id_fkey';
          columns: ['page_id','maintenance_id'];
          referencedRelation: 'status_maintenance';
          referencedColumns: ['page_id', 'id'];
        }, {
          foreignKeyName: 'status_maintenance_components_page_id_component_id_fkey';
          columns: ['page_id','component_id'];
          referencedRelation: 'status_components';
          referencedColumns: ['page_id', 'id'];
        }];
      };
      organizations: {
        Row: { id: string; owner_id: string; name: string; created_at: string };
        Insert: { id?: string; owner_id: string; name: string; created_at?: string };
        Update: Partial<Database['public']['Tables']['organizations']['Row']>;
        Relationships: [{
          foreignKeyName: 'organizations_owner_id_fkey';
          columns: ['owner_id'];
          referencedRelation: 'users';
          referencedColumns: ['id'];
        }];
      };
      organization_members: {
        Row: {
          organization_id: string;
          user_id: string;
          role: 'owner' | 'admin' | 'member' | 'viewer';
          status: 'active' | 'pending';
        };
        Insert: Database['public']['Tables']['organization_members']['Row'];
        Update: Partial<Database['public']['Tables']['organization_members']['Row']>;
        Relationships: [{
          foreignKeyName: 'organization_members_organization_id_fkey';
          columns: ['organization_id'];
          referencedRelation: 'organizations';
          referencedColumns: ['id'];
        }, {
          foreignKeyName: 'organization_members_user_id_fkey';
          columns: ['user_id'];
          referencedRelation: 'users';
          referencedColumns: ['id'];
        }];
      };
      organization_projects: {
        Row: { organization_id: string; project_id: string };
        Insert: Database['public']['Tables']['organization_projects']['Row'];
        Update: Partial<Database['public']['Tables']['organization_projects']['Row']>;
        Relationships: [{
          foreignKeyName: 'organization_projects_organization_id_fkey';
          columns: ['organization_id'];
          referencedRelation: 'organizations';
          referencedColumns: ['id'];
        }, {
          foreignKeyName: 'organization_projects_project_id_fkey';
          columns: ['project_id'];
          isOneToOne: true;
          referencedRelation: 'projects';
          referencedColumns: ['id'];
        }];
      };
      capture_reconciliation: {
        Row: CaptureReconciliation;
        Insert: Pick<CaptureReconciliation, 'provider_payment_id' | 'provider_order_id' | 'amount_paise' | 'currency' | 'state'> & Partial<CaptureReconciliation>;
        Update: Partial<CaptureReconciliation>;
        Relationships: [];
      };
      activity_logs: {
        Row: {
          id: string;
          user_id: string | null;
          project_id: string | null;
          action: string;
          details: string | null;
          status: string | null;
          ip_address: string | null;
          session_id: string | null;
          resource: string | null;
          user_agent: string | null;
          entity_type: string | null;
          entity_id: string | null;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          project_id?: string | null;
          action: string;
          details?: string | null;
          status?: string | null;
          ip_address?: string | null;
          session_id?: string | null;
          resource?: string | null;
          user_agent?: string | null;
          entity_type?: string | null;
          entity_id?: string | null;
          metadata?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          project_id?: string | null;
          action?: string;
          details?: string | null;
          status?: string | null;
          ip_address?: string | null;
          session_id?: string | null;
          resource?: string | null;
          user_agent?: string | null;
          entity_type?: string | null;
          entity_id?: string | null;
          metadata?: Json | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'activity_logs_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'activity_logs_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      alert_events: {
        Row: {
          id: number;
          alert_id: string;
          triggered_at: string;
          metric_value: number | null;
          message: string | null;
        };
        Insert: {
          id?: never;
          alert_id: string;
          triggered_at?: string;
          metric_value?: number | null;
          message?: string | null;
        };
        Update: {
          id?: never;
          alert_id?: string;
          triggered_at?: string;
          metric_value?: number | null;
          message?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'alert_events_alert_id_fkey';
            columns: ['alert_id'];
            isOneToOne: false;
            referencedRelation: 'alerts';
            referencedColumns: ['id'];
          },
        ];
      };
      alerts: {
        Row: {
          id: string;
          project_id: string;
          name: string;
          metric: string;
          condition: string;
          threshold: number | null;
          enabled: boolean;
          last_triggered_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          name: string;
          metric: string;
          condition: string;
          threshold?: number | null;
          enabled?: boolean;
          last_triggered_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          name?: string;
          metric?: string;
          condition?: string;
          threshold?: number | null;
          enabled?: boolean;
          last_triggered_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'alerts_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      alpha_feature_usage: {
        Row: {
          id: string;
          user_id: string;
          feature_key: string;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          feature_key: string;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          feature_key?: string;
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'alpha_feature_usage_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      analytics_daily: {
        Row: {
          id: number;
          project_id: string;
          date: string;
          visitors: number;
          sessions: number;
          page_views: number;
          events: number;
        };
        Insert: {
          id?: never;
          project_id: string;
          date: string;
          visitors?: number;
          sessions?: number;
          page_views?: number;
          events?: number;
        };
        Update: {
          id?: never;
          project_id?: string;
          date?: string;
          visitors?: number;
          sessions?: number;
          page_views?: number;
          events?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'analytics_daily_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      api_keys: {
        Row: {
          id: string;
          project_id: string;
          name: string;
          key_prefix: string;
          key_hash: string;
          last_used_at: string | null;
          expires_at: string | null;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          name: string;
          key_prefix: string;
          key_hash: string;
          last_used_at?: string | null;
          expires_at?: string | null;
          revoked_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          name?: string;
          key_prefix?: string;
          key_hash?: string;
          last_used_at?: string | null;
          expires_at?: string | null;
          revoked_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'api_keys_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_logs: {
        Row: {
          id: string;
          user_id: string | null;
          action: string;
          target: string | null;
          details: Json | null;
          metadata: Json | null;
          ip_address: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          action: string;
          target?: string | null;
          details?: Json | null;
          metadata?: Json | null;
          ip_address?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          action?: string;
          target?: string | null;
          details?: Json | null;
          metadata?: Json | null;
          ip_address?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'audit_logs_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      counters: {
        Row: {
          id: string;
          project_id: string;
          key: string;
          count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          key?: string;
          count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          key?: string;
          count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'counters_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      custom_dashboards: {
        Row: {
          id: string;
          project_id: string | null;
          user_id: string;
          name: string;
          layout: Json;
          is_org_wide: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id?: string | null;
          user_id: string;
          name: string;
          layout?: Json;
          is_org_wide?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string | null;
          user_id?: string;
          name?: string;
          layout?: Json;
          is_org_wide?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'custom_dashboards_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'custom_dashboards_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      events: {
        Row: {
          id: number;
          project_id: string;
          visitor_id: string | null;
          session_id: string | null;
          event_name: string;
          event_category: string | null;
          page_path: string | null;
          properties: Json | null;
          occurred_at: string;
        };
        Insert: {
          id?: never;
          project_id: string;
          visitor_id?: string | null;
          session_id?: string | null;
          event_name: string;
          event_category?: string | null;
          page_path?: string | null;
          properties?: Json | null;
          occurred_at?: string;
        };
        Update: {
          id?: never;
          project_id?: string;
          visitor_id?: string | null;
          session_id?: string | null;
          event_name?: string;
          event_category?: string | null;
          page_path?: string | null;
          properties?: Json | null;
          occurred_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'events_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'events_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'sessions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'events_visitor_id_fkey';
            columns: ['visitor_id'];
            isOneToOne: false;
            referencedRelation: 'visitors';
            referencedColumns: ['id'];
          },
        ];
      };
      ingested_events: {
        Row: {
          id: number;
          project_id: string;
          event_id: string;
          month: string;
          created_at: string;
        };
        Insert: {
          id?: never;
          project_id: string;
          event_id: string;
          month: string;
          created_at?: string;
        };
        Update: {
          id?: never;
          project_id?: string;
          event_id?: string;
          month?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ingested_events_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          message: string;
          type: string;
          is_read: boolean;
          read: boolean | null;
          action_url: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          message: string;
          type?: string;
          is_read?: boolean;
          read?: boolean | null;
          action_url?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          message?: string;
          type?: string;
          is_read?: boolean;
          read?: boolean | null;
          action_url?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      page_views: {
        Row: {
          id: string;
          user_id: string | null;
          project_id: string;
          visitor_id: string | null;
          session_id: string | null;
          page_url: string | null;
          path: string | null;
          url: string | null;
          title: string | null;
          referrer: string | null;
          viewed_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          project_id: string;
          visitor_id?: string | null;
          session_id?: string | null;
          page_url?: string | null;
          path?: string | null;
          url?: string | null;
          title?: string | null;
          referrer?: string | null;
          viewed_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          project_id?: string;
          visitor_id?: string | null;
          session_id?: string | null;
          page_url?: string | null;
          path?: string | null;
          url?: string | null;
          title?: string | null;
          referrer?: string | null;
          viewed_at?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'page_views_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'page_views_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'sessions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'page_views_visitor_id_fkey';
            columns: ['visitor_id'];
            isOneToOne: false;
            referencedRelation: 'visitors';
            referencedColumns: ['id'];
          },
        ];
      };
      payments: {
        Row: {
          id: string;
          user_id: string | null;
          amount: number;
          currency: string;
          status: string;
          method: string;
          plan_id: string | null;
          provider_payment_id: string | null;
          provider_order_id: string | null;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          amount: number;
          currency?: string;
          status?: string;
          method?: string;
          plan_id?: string | null;
          provider_payment_id?: string | null;
          provider_order_id?: string | null;
          metadata?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          amount?: number;
          currency?: string;
          status?: string;
          method?: string;
          plan_id?: string | null;
          provider_payment_id?: string | null;
          provider_order_id?: string | null;
          metadata?: Json | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payments_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      plans: {
        Row: {
          id: string;
          name: string;
          price: number | null;
          price_usd: number | null;
          price_inr: number | null;
          interval: string | null;
          monthly_events: number | null;
          visitor_limit: number | null;
          max_projects: number | null;
          project_limit: number | null;
          storage_limit: number | null;
          retention_days: number | null;
          allowed_origins: number | null;
          allowed_origins_limit: number | null;
          refresh_rate: number | null;
          live_logs: boolean | null;
          email_integrity: boolean | null;
          share_report: number | null;
          team_members_limit: number | null;
          share_reports_limit: number | null;
          share_link_expiry_days: number | null;
          api_requests_per_minute: number | null;
          ingestion_events_per_second: number | null;
          ingestion_burst: number | null;
          description: string | null;
          features: Json;
          limits: Json;
          entitlements: Json;
          access: Json;
          created_at: string | null;
          updated_at: string;
        };
        Insert: {
          id: string;
          name: string;
          price?: number | null;
          price_usd?: number | null;
          price_inr?: number | null;
          interval?: string | null;
          monthly_events?: number | null;
          visitor_limit?: number | null;
          max_projects?: number | null;
          project_limit?: number | null;
          storage_limit?: number | null;
          retention_days?: number | null;
          allowed_origins?: number | null;
          allowed_origins_limit?: number | null;
          refresh_rate?: number | null;
          live_logs?: boolean | null;
          email_integrity?: boolean | null;
          share_report?: number | null;
          team_members_limit?: number | null;
          share_reports_limit?: number | null;
          share_link_expiry_days?: number | null;
          api_requests_per_minute?: number | null;
          ingestion_events_per_second?: number | null;
          ingestion_burst?: number | null;
          description?: string | null;
          features?: Json;
          limits?: Json;
          entitlements?: Json;
          access?: Json;
          created_at?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          price?: number | null;
          price_usd?: number | null;
          price_inr?: number | null;
          interval?: string | null;
          monthly_events?: number | null;
          visitor_limit?: number | null;
          max_projects?: number | null;
          project_limit?: number | null;
          storage_limit?: number | null;
          retention_days?: number | null;
          allowed_origins?: number | null;
          allowed_origins_limit?: number | null;
          refresh_rate?: number | null;
          live_logs?: boolean | null;
          email_integrity?: boolean | null;
          share_report?: number | null;
          team_members_limit?: number | null;
          share_reports_limit?: number | null;
          share_link_expiry_days?: number | null;
          api_requests_per_minute?: number | null;
          ingestion_events_per_second?: number | null;
          ingestion_burst?: number | null;
          description?: string | null;
          features?: Json;
          limits?: Json;
          entitlements?: Json;
          access?: Json;
          created_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          email: string | null;
          avatar_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          email?: string | null;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          email?: string | null;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      project_invitations: {
        Row: {
          id: string;
          project_id: string;
          invited_by: string;
          invited_email: string;
          role: 'admin' | 'analyst' | 'viewer';
          token_hash: string;
          status: 'pending' | 'accepted' | 'rejected' | 'revoked' | 'expired';
          expires_at: string;
          responded_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          invited_by: string;
          invited_email: string;
          role?: 'admin' | 'analyst' | 'viewer';
          token_hash: string;
          status?: 'pending' | 'accepted' | 'rejected' | 'revoked' | 'expired';
          expires_at?: string;
          responded_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          invited_by?: string;
          invited_email?: string;
          role?: 'admin' | 'analyst' | 'viewer';
          token_hash?: string;
          status?: 'pending' | 'accepted' | 'rejected' | 'revoked' | 'expired';
          expires_at?: string;
          responded_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'project_invitations_invited_by_fkey';
            columns: ['invited_by'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'project_invitations_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      project_members: {
        Row: {
          id: string;
          project_id: string;
          user_id: string;
          role: 'owner' | 'admin' | 'editor' | 'analyst' | 'viewer';
          status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          user_id: string;
          role?: 'owner' | 'admin' | 'editor' | 'analyst' | 'viewer';
          status?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          user_id?: string;
          role?: 'owner' | 'admin' | 'editor' | 'analyst' | 'viewer';
          status?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'project_members_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      project_origins: {
        Row: {
          id: string;
          project_id: string;
          origin: string;
          hostname: string;
          status: 'pending' | 'verified' | 'blocked';
          verification_method: 'dns_txt' | 'file' | 'legacy_migration' | null;
          verification_token: string;
          verified_at: string | null;
          blocked_at: string | null;
          last_checked_at: string | null;
          dns_missing_since: string | null;
          dns_next_check_at: string;
          dns_enforced: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          origin: string;
          hostname: string;
          status?: 'pending' | 'verified' | 'blocked';
          verification_method?: 'dns_txt' | 'file' | 'legacy_migration' | null;
          verification_token: string;
          verified_at?: string | null;
          blocked_at?: string | null;
          last_checked_at?: string | null;
          dns_missing_since?: string | null;
          dns_next_check_at?: string;
          dns_enforced?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          origin?: string;
          hostname?: string;
          status?: 'pending' | 'verified' | 'blocked';
          verification_method?: 'dns_txt' | 'file' | 'legacy_migration' | null;
          verification_token?: string;
          verified_at?: string | null;
          blocked_at?: string | null;
          last_checked_at?: string | null;
          dns_missing_since?: string | null;
          dns_next_check_at?: string;
          dns_enforced?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'project_origins_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      project_tracking_ids: {
        Row: {
          id: string;
          project_id: string;
          tracking_id: string;
          status: 'active' | 'legacy' | 'revoked';
          is_primary: boolean;
          created_by: string | null;
          created_at: string;
          last_event_at: string | null;
          revoked_at: string | null;
          revoked_by: string | null;
        };
        Insert: {
          id?: string;
          project_id: string;
          tracking_id: string;
          status?: 'active' | 'legacy' | 'revoked';
          is_primary?: boolean;
          created_by?: string | null;
          created_at?: string;
          last_event_at?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
        };
        Update: {
          id?: string;
          project_id?: string;
          tracking_id?: string;
          status?: 'active' | 'legacy' | 'revoked';
          is_primary?: boolean;
          created_by?: string | null;
          created_at?: string;
          last_event_at?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'project_tracking_ids_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      project_settings: {
        Row: {
          project_id: string;
          tracking_enabled: boolean;
          anonymize_ip: boolean;
          respect_dnt: boolean;
          session_timeout_minutes: number;
          retention_days: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          project_id: string;
          tracking_enabled?: boolean;
          anonymize_ip?: boolean;
          respect_dnt?: boolean;
          session_timeout_minutes?: number;
          retention_days?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          project_id?: string;
          tracking_enabled?: boolean;
          anonymize_ip?: boolean;
          respect_dnt?: boolean;
          session_timeout_minutes?: number;
          retention_days?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'project_settings_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: true;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      projects: {
        Row: {
          id: string;
          name: string;
          user_id: string | null;
          owner_id: string | null;
          tracking_id: string;
          target_url: string | null;
          allowed_origins: string | null;
          is_active: boolean;
          is_pinned: boolean | null;
          timezone: string | null;
          notifications: Json | null;
          plan: string | null;
          share_token: string | null;
          is_public_shared: boolean;
          slug: string | null;
          domain: string | null;
          environment: string;
          description: string | null;
          tracking_enabled: boolean;
          archived_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          user_id?: string | null;
          owner_id?: string | null;
          tracking_id: string;
          target_url?: string | null;
          allowed_origins?: string | null;
          is_active?: boolean;
          is_pinned?: boolean | null;
          timezone?: string | null;
          notifications?: Json | null;
          plan?: string | null;
          share_token?: string | null;
          is_public_shared?: boolean;
          slug?: string | null;
          domain?: string | null;
          environment?: string;
          description?: string | null;
          tracking_enabled?: boolean;
          archived_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          user_id?: string | null;
          owner_id?: string | null;
          tracking_id?: string;
          target_url?: string | null;
          allowed_origins?: string | null;
          is_active?: boolean;
          is_pinned?: boolean | null;
          timezone?: string | null;
          notifications?: Json | null;
          plan?: string | null;
          share_token?: string | null;
          is_public_shared?: boolean;
          slug?: string | null;
          domain?: string | null;
          environment?: string;
          description?: string | null;
          tracking_enabled?: boolean;
          archived_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      scheduled_reports: {
        Row: {
          id: string;
          project_id: string;
          user_id: string;
          recipient_email: string;
          cadence: 'daily' | 'weekly' | 'monthly';
          format: 'csv' | 'pdf';
          is_active: boolean;
          last_sent_at: string | null;
          last_status: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          user_id: string;
          recipient_email: string;
          cadence?: 'daily' | 'weekly' | 'monthly';
          format?: 'csv' | 'pdf';
          is_active?: boolean;
          last_sent_at?: string | null;
          last_status?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          user_id?: string;
          recipient_email?: string;
          cadence?: 'daily' | 'weekly' | 'monthly';
          format?: 'csv' | 'pdf';
          is_active?: boolean;
          last_sent_at?: string | null;
          last_status?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'scheduled_reports_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scheduled_reports_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      sessions: {
        Row: {
          id: string;
          project_id: string;
          visitor_id: string | null;
          session_id: string;
          started_at: string;
          ended_at: string | null;
          last_activity_at: string;
          duration_seconds: number | null;
          page_views: number;
          event_count: number;
          entry_page: string | null;
          exit_page: string | null;
          referrer: string | null;
          utm_source: string | null;
          utm_medium: string | null;
          utm_campaign: string | null;
          device_type: string | null;
          browser: string | null;
          operating_system: string | null;
          country_code: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          visitor_id?: string | null;
          session_id: string;
          started_at?: string;
          ended_at?: string | null;
          last_activity_at?: string;
          duration_seconds?: number | null;
          page_views?: number;
          event_count?: number;
          entry_page?: string | null;
          exit_page?: string | null;
          referrer?: string | null;
          utm_source?: string | null;
          utm_medium?: string | null;
          utm_campaign?: string | null;
          device_type?: string | null;
          browser?: string | null;
          operating_system?: string | null;
          country_code?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          visitor_id?: string | null;
          session_id?: string;
          started_at?: string;
          ended_at?: string | null;
          last_activity_at?: string;
          duration_seconds?: number | null;
          page_views?: number;
          event_count?: number;
          entry_page?: string | null;
          exit_page?: string | null;
          referrer?: string | null;
          utm_source?: string | null;
          utm_medium?: string | null;
          utm_campaign?: string | null;
          device_type?: string | null;
          browser?: string | null;
          operating_system?: string | null;
          country_code?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'sessions_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sessions_visitor_id_fkey';
            columns: ['visitor_id'];
            isOneToOne: false;
            referencedRelation: 'visitors';
            referencedColumns: ['id'];
          },
        ];
      };
      shared_reports: {
        Row: {
          id: string;
          project_id: string;
          user_id: string;
          month: string;
          token_hash: string;
          report_title: string | null;
          range_key: string;
          snapshot_data: Json;
          expires_at: string;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          user_id: string;
          month: string;
          token_hash: string;
          report_title?: string | null;
          range_key?: string;
          snapshot_data?: Json;
          expires_at: string;
          revoked_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          user_id?: string;
          month?: string;
          token_hash?: string;
          report_title?: string | null;
          range_key?: string;
          snapshot_data?: Json;
          expires_at?: string;
          revoked_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shared_reports_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shared_reports_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      usages: {
        Row: {
          id: string;
          user_id: string | null;
          project_id: string | null;
          month: string | null;
          views: number | null;
          event_type: string | null;
          count: number | null;
          period: string | null;
          period_start: string | null;
          period_end: string | null;
          shared_reports_created: number;
          alerts_sent: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          project_id?: string | null;
          month?: string | null;
          views?: number | null;
          event_type?: string | null;
          count?: number | null;
          period?: string | null;
          period_start?: string | null;
          period_end?: string | null;
          shared_reports_created?: number;
          alerts_sent?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          project_id?: string | null;
          month?: string | null;
          views?: number | null;
          event_type?: string | null;
          count?: number | null;
          period?: string | null;
          period_start?: string | null;
          period_end?: string | null;
          shared_reports_created?: number;
          alerts_sent?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'usages_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'usages_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      user_sessions: {
        Row: {
          id: string;
          user_id: string;
          token_id: string;
          purpose: string;
          user_agent: string | null;
          ip: string | null;
          created_at: string;
          last_seen_at: string;
          expires_at: string;
          revoked_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          token_id: string;
          purpose?: string;
          user_agent?: string | null;
          ip?: string | null;
          created_at?: string;
          last_seen_at?: string;
          expires_at: string;
          revoked_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          token_id?: string;
          purpose?: string;
          user_agent?: string | null;
          ip?: string | null;
          created_at?: string;
          last_seen_at?: string;
          expires_at?: string;
          revoked_at?: string | null;
        };
        Relationships: [];
      };
      users: {
        Row: {
          id: string;
          email: string;
          password_hash: string | null;
          name: string | null;
          role: string;
          is_verified: boolean;
          plan: string;
          plan_id: string | null;
          custom_limits: Json | null;
          otp_code: string | null;
          otp_expires_at: string | null;
          reset_token: string | null;
          reset_token_expires_at: string | null;
          google_id: string | null;
          avatar_url: string | null;
          bio: string | null;
          timezone: string | null;
          language: string | null;
          job_title: string | null;
          notification_preferences: Json | null;
          linked_accounts: Json | null;
          storage_used: number | null;
          storage_limit: number | null;
          alpha_revoked: boolean;
          alpha_flags: Json;
          razorpay_customer_id: string | null;
          razorpay_subscription_id: string | null;
          telegram_chat_id: string | null;
          telegram_bot_token: string | null;
          telegram_notifications_enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          email: string;
          password_hash?: string | null;
          name?: string | null;
          role?: string;
          is_verified?: boolean;
          plan?: string;
          plan_id?: string | null;
          custom_limits?: Json | null;
          otp_code?: string | null;
          otp_expires_at?: string | null;
          reset_token?: string | null;
          reset_token_expires_at?: string | null;
          google_id?: string | null;
          avatar_url?: string | null;
          bio?: string | null;
          timezone?: string | null;
          language?: string | null;
          job_title?: string | null;
          notification_preferences?: Json | null;
          linked_accounts?: Json | null;
          storage_used?: number | null;
          storage_limit?: number | null;
          alpha_revoked?: boolean;
          alpha_flags?: Json;
          razorpay_customer_id?: string | null;
          razorpay_subscription_id?: string | null;
          telegram_chat_id?: string | null;
          telegram_bot_token?: string | null;
          telegram_notifications_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          password_hash?: string | null;
          name?: string | null;
          role?: string;
          is_verified?: boolean;
          plan?: string;
          plan_id?: string | null;
          custom_limits?: Json | null;
          otp_code?: string | null;
          otp_expires_at?: string | null;
          reset_token?: string | null;
          reset_token_expires_at?: string | null;
          google_id?: string | null;
          avatar_url?: string | null;
          bio?: string | null;
          timezone?: string | null;
          language?: string | null;
          job_title?: string | null;
          notification_preferences?: Json | null;
          linked_accounts?: Json | null;
          storage_used?: number | null;
          storage_limit?: number | null;
          alpha_revoked?: boolean;
          alpha_flags?: Json;
          razorpay_customer_id?: string | null;
          razorpay_subscription_id?: string | null;
          telegram_chat_id?: string | null;
          telegram_bot_token?: string | null;
          telegram_notifications_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      visitors: {
        Row: {
          id: string;
          user_id: string | null;
          project_id: string | null;
          session_id: string | null;
          ip_address: string | null;
          user_agent: string | null;
          page_url: string | null;
          referrer: string | null;
          device_type: string | null;
          browser: string | null;
          browser_version: string | null;
          os: string | null;
          operating_system: string | null;
          operating_system_version: string | null;
          country: string | null;
          country_code: string | null;
          country_name: string | null;
          city: string | null;
          region: string | null;
          language: string | null;
          visitor_hash: string | null;
          utm_source: string | null;
          utm_medium: string | null;
          utm_campaign: string | null;
          is_active: boolean;
          first_seen_at: string;
          last_seen_at: string;
          last_seen: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          project_id?: string | null;
          session_id?: string | null;
          ip_address?: string | null;
          user_agent?: string | null;
          page_url?: string | null;
          referrer?: string | null;
          device_type?: string | null;
          browser?: string | null;
          browser_version?: string | null;
          os?: string | null;
          operating_system?: string | null;
          operating_system_version?: string | null;
          country?: string | null;
          country_code?: string | null;
          country_name?: string | null;
          city?: string | null;
          region?: string | null;
          language?: string | null;
          visitor_hash?: string | null;
          utm_source?: string | null;
          utm_medium?: string | null;
          utm_campaign?: string | null;
          is_active?: boolean;
          first_seen_at?: string;
          last_seen_at?: string;
          last_seen?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          project_id?: string | null;
          session_id?: string | null;
          ip_address?: string | null;
          user_agent?: string | null;
          page_url?: string | null;
          referrer?: string | null;
          device_type?: string | null;
          browser?: string | null;
          browser_version?: string | null;
          os?: string | null;
          operating_system?: string | null;
          operating_system_version?: string | null;
          country?: string | null;
          country_code?: string | null;
          country_name?: string | null;
          city?: string | null;
          region?: string | null;
          language?: string | null;
          visitor_hash?: string | null;
          utm_source?: string | null;
          utm_medium?: string | null;
          utm_campaign?: string | null;
          is_active?: boolean;
          first_seen_at?: string;
          last_seen_at?: string;
          last_seen?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'visitors_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
        ];
      };
      webhook_deliveries: {
        Row: {
          id: string;
          webhook_id: string;
          project_id: string;
          event_type: string;
          status: 'pending' | 'success' | 'failed';
          attempt_count: number;
          http_status: number | null;
          error_message: string | null;
          next_retry_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          webhook_id: string;
          project_id: string;
          event_type: string;
          status?: 'pending' | 'success' | 'failed';
          attempt_count?: number;
          http_status?: number | null;
          error_message?: string | null;
          next_retry_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          webhook_id?: string;
          project_id?: string;
          event_type?: string;
          status?: 'pending' | 'success' | 'failed';
          attempt_count?: number;
          http_status?: number | null;
          error_message?: string | null;
          next_retry_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'webhook_deliveries_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'webhook_deliveries_webhook_id_fkey';
            columns: ['webhook_id'];
            isOneToOne: false;
            referencedRelation: 'webhooks';
            referencedColumns: ['id'];
          },
        ];
      };
      webhooks: {
        Row: {
          id: string;
          project_id: string;
          user_id: string;
          url: string;
          events: string[];
          secret_hash: string;
          secret_prefix: string;
          is_active: boolean;
          last_triggered_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          user_id: string;
          url: string;
          events?: string[];
          secret_hash: string;
          secret_prefix: string;
          is_active?: boolean;
          last_triggered_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          user_id?: string;
          url?: string;
          events?: string[];
          secret_hash?: string;
          secret_prefix?: string;
          is_active?: boolean;
          last_triggered_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'webhooks_project_id_fkey';
            columns: ['project_id'];
            isOneToOne: false;
            referencedRelation: 'projects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'webhooks_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      record_dns_check: {
        Args: { p_id: string; p_updated_at: string; p_result: string };
        Returns: undefined;
      };
      regenerate_project_tracking_id: {
        Args: { p_project_id: string; p_new_tracking_id: string; p_actor_id: string; p_max_legacy?: number };
        Returns: { new_tracking_id: string; previous_tracking_id: string; legacy_count: number }[];
      };
      revoke_project_tracking_id: {
        Args: { p_project_id: string; p_tracking_id: string; p_actor_id: string };
        Returns: { revoked_tracking_id: string; revoked_at: string }[];
      };
      apply_captured_payment: {
        Args: { p_user: string; p_plan: string; p_amount: number; p_payment: string; p_order: string };
        Returns: boolean;
      };
      coupon_has_capacity: {
        Args: { p_coupon: string; p_user: string; p_ignore: string | null };
        Returns: boolean;
      };
      confirm_capture_refund: {
        Args: { p_payment: string; p_order: string; p_paise: number; p_reference: string };
        Returns: boolean;
      };
      reconcile_capture: {
        Args: {
          p_payment: string;
          p_order: string;
          p_paise: number;
          p_currency: string;
          p_status: string;
          p_user: string | null;
          p_plan: string | null;
          p_receipt: string | null;
          p_promotions: boolean;
        };
        Returns: 'applied' | 'duplicate' | 'review' | 'retry' | 'refunded';
      };
      transition_project_invitation: {
        Args: {
          p_project: string; p_actor: string; p_action: 'create' | 'accept' | 'reject' | 'revoke';
          p_hash: string | null; p_invitation: string | null; p_email: string | null;
          p_role: string | null; p_policy: Json;
        };
        Returns: Json;
      };
      rotate_project_api_key: {
        Args: { p_project: string; p_actor: string; p_key: string; p_prefix: string; p_hash: string };
        Returns: Json;
      };
      list_accessible_projects: {
        Args: { p_user: string };
        Returns: Json;
      };
      status_access: {
        Args: { p_actor: string; p_org: string | null; p_page: string | null; p_manager: boolean };
        Returns: Json;
      };
      status_record: {
        Args: { p_actor: string; p_page: string; p_action: string; p_target: string };
        Returns: undefined;
      };
      status_event_visible: {
        Args: { p_incident: string | null; p_maintenance: string | null };
        Returns: boolean;
      };
      status_site: { Args: { p_slug: string; p_data: Json }; Returns: Json };
      status_domain_site: { Args: { p_host: string; p_data: Json }; Returns: Json };
      status_domain_api: Database['public']['Functions']['status_pages_api'];
      status_delivery_site: Database['public']['Functions']['status_site'];
      status_delivery_admin: Database['public']['Functions']['status_pages_api'];
      status_postmortem: Database['public']['Functions']['status_pages_api'];
      status_consent: { Args: { p_slug: string; p_action: string; p_data: Json }; Returns: boolean };
      status_snapshot: Database['public']['Functions']['status_public_api'];
      status_public_api: {
        Args: { p_slug: string; p_section: 'summary' | 'components' | 'history' | 'incidents' | 'maintenance';
          p_limit: number; p_cursor: string | null };
        Returns: Json;
      };
      status_workspaces: Database['public']['Functions']['status_pages_api'];
      status_branding: Database['public']['Functions']['status_pages_api'];
      status_pages_api: {
        Args: { p_actor: string; p_action: string; p_id: string | null; p_data: Json };
        Returns: Json;
      };
      status_checks_api: {
        Args: { p_actor: string; p_action: 'monitor.checks'; p_id: string; p_data: Json };
        Returns: Json;
      };
      status_configure_api: {
        Args: { p_actor: string; p_action: string; p_id: string | null; p_data: Json };
        Returns: Json;
      };
      status_monitors_api: {
        Args: { p_actor: string; p_action: string; p_id: string | null; p_data: Json };
        Returns: Json;
      };
      status_operations_api: {
        Args: { p_actor: string; p_action: string; p_id: string | null; p_data: Json };
        Returns: Json;
      };
      list_organizations: {
        Args: { p_user: string };
        Returns: Json;
      };
      manage_organization: {
        Args: {
          p_user: string;
          p_action: 'create' | 'rename' | 'delete' | 'invite' | 'role' | 'accept' | 'remove' | 'attach' | 'detach';
          p_org?: string | null;
          p_name?: string | null;
          p_email?: string | null;
          p_role?: 'admin' | 'member' | 'viewer' | null;
          p_member?: string | null;
          p_project?: string | null;
        };
        Returns: Json;
      };
      manage_promotion: {
        Args: { p_actor: string; p_action: string; p_id: string | null; p_data: Json };
        Returns: string;
      };
      quote_checkout: {
        Args: { p_user: string; p_plan: string; p_code: string | null; p_offer: string | null; p_create: boolean };
        Returns: Json;
      };
      apply_captured_payment_v2: {
        Args: {
          p_user: string;
          p_plan: string;
          p_amount: number;
          p_gross_amount: number;
          p_discount_amount: number;
          p_payment: string;
          p_order: string;
          p_currency: string;
          p_status: string;
          p_coupon_id?: string | null;
          p_offer_id?: string | null;
        };
        Returns: boolean;
      };
      create_project_with_quota: {
        Args: {
          p_user_id: string;
          p_name: string;
          p_tracking_id: string;
          p_allowed_origins?: string | null;
          p_description?: string | null;
          p_enforce_quota?: boolean;
        };
        Returns: Json;
      };
      entitlement_limit: {
        Args: { overrides: Json; key_name: string; fallback: number };
        Returns: number;
      };
      record_analytics_hit: {
        Args: {
          p_user_id: string;
          p_project_id: string;
          p_month: string;
          p_limit: number | null;
          p_event_id: string | null;
          p_enforce_limit: boolean;
          p_hit: Json;
        };
        Returns: Json;
      };
      consume_monthly_event_quota_v2: {
        Args: {
          p_user_id: string;
          p_project_id: string;
          p_month: string;
          p_limit?: number | null;
          p_event_id?: string | null;
          p_enforce_limit?: boolean;
        };
        Returns: Json;
      };
      cleanup_expired_analytics_v2: {
        Args: { p_now?: string; p_enforce_plan_ceiling?: boolean };
        Returns: Json;
      };
      has_project_access: {
        Args: { p_id: string };
        Returns: boolean;
      };
      increment_project_counter: {
        Args: { p_id: string };
        Returns: undefined;
      };
      consume_monthly_event_quota: {
        Args: {
          p_user_id: string;
          p_project_id: string;
          p_month: string;
          p_limit: number;
          p_event_id?: string | null;
        };
        Returns: Json;
      };
      check_shared_report_quota: {
        Args: {
          p_user_id: string;
          p_month: string;
          p_limit: number;
        };
        Returns: Json;
      };
      cleanup_expired_analytics: {
        Args: { p_now?: string };
        Returns: Json;
      };
      get_dashboard_summary: {
        Args: { p_project_id: string | null; p_start: string; p_end: string };
        Returns: Json;
      };
      get_dashboard_comparison: {
        Args: { p_project_id: string | null; p_start: string; p_end: string };
        Returns: Json;
      };
      get_visitors_timeseries: {
        Args: {
          p_project_id: string | null;
          p_start: string;
          p_end: string;
          p_interval?: string;
        };
        Returns: Json;
      };
      get_live_visitors: {
        Args: { p_project_id: string | null };
        Returns: Json;
      };
      get_traffic_sources: {
        Args: { p_project_id: string | null; p_start: string; p_end: string };
        Returns: Json;
      };
      get_top_pages: {
        Args: {
          p_project_id: string | null;
          p_start: string;
          p_end: string;
          p_limit?: number;
        };
        Returns: Json;
      };
      get_geography: {
        Args: { p_project_id: string | null; p_start: string; p_end: string };
        Returns: Json;
      };
      get_devices: {
        Args: { p_project_id: string | null; p_start: string; p_end: string };
        Returns: Json;
      };
      get_browsers: {
        Args: { p_project_id: string | null; p_start: string; p_end: string };
        Returns: Json;
      };
      get_operating_systems: {
        Args: { p_project_id: string | null; p_start: string; p_end: string };
        Returns: Json;
      };
      get_event_summary: {
        Args: { p_project_id: string | null; p_start: string; p_end: string };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type PublicSchema = Database['public'];
export type TableName = keyof PublicSchema['Tables'];
export type DbFunctions = PublicSchema['Functions'];

export type Tables<T extends TableName> = PublicSchema['Tables'][T]['Row'];
export type TablesInsert<T extends TableName> = PublicSchema['Tables'][T]['Insert'];
export type TablesUpdate<T extends TableName> = PublicSchema['Tables'][T]['Update'];
