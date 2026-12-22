-- Read-only assertions for an installed schema. Include every overload.
DO $check$
DECLARE
  tables text[] := ARRAY['users','user_sessions','projects','project_members','project_invitations','api_keys'];
  functions text[] := ARRAY['list_accessible_projects','transition_project_invitation','rotate_project_api_key',
    'create_project_with_quota','record_analytics_hit','cleanup_expired_analytics_v2'];
  name_ text;
  oid_ oid;
  role_ text;
  op text;
BEGIN
  IF to_regclass('public.payment_orders') IS NOT NULL THEN
    tables := tables || ARRAY['organizations','organization_members','organization_projects'];
    functions := functions || ARRAY['list_organizations','manage_organization'];
    tables := tables || ARRAY['status_pages','status_components'];
    functions := functions || ARRAY['status_access','status_record','status_pages_api'];
    tables := tables || ARRAY['status_monitors'];
    functions := functions || ARRAY['status_monitors_api'];
    tables := tables || ARRAY['status_incidents','status_incident_updates','status_maintenance',
      'status_incident_components','status_maintenance_components'];
    functions := functions || ARRAY['status_operations_api'];
    functions := functions || ARRAY['status_event_visible','status_public_api'];
    tables := tables || ARRAY['status_domains'];
    functions := functions || ARRAY['status_domain_api','status_domain_site','status_consent',
      'status_delivery_admin','status_delivery_site','status_postmortem'];
    FOREACH name_ IN ARRAY ARRAY['status_notifications','status_subscribers'] LOOP
      oid_:=to_regclass('public.'||name_);
      IF NOT EXISTS (SELECT FROM pg_class WHERE oid=oid_ AND relrowsecurity)
        OR NOT EXISTS (SELECT FROM pg_policy WHERE polrelid=oid_) THEN
        RAISE EXCEPTION 'Missing private delivery policy on %',name_;
      END IF;
      FOREACH role_ IN ARRAY ARRAY['anon','authenticated','service_role','wp_status_worker','wp_status_dispatch'] LOOP
        IF has_table_privilege(role_,oid_,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          OR has_any_column_privilege(role_,oid_,'SELECT,INSERT,UPDATE,REFERENCES') THEN
          RAISE EXCEPTION 'Unexpected delivery access for % on %',role_,name_;
        END IF;
      END LOOP;
    END LOOP;
    tables := tables || ARRAY['payments','payment_orders','capture_reconciliation','admin_offers','coupons','coupon_redemptions'];
    functions := functions || ARRAY['quote_checkout','coupon_has_capacity','apply_captured_payment_v2',
      'reconcile_capture','confirm_capture_refund','manage_promotion'];
  END IF;
  FOREACH name_ IN ARRAY tables LOOP
    oid_ := to_regclass('public.' || name_);
    IF NOT EXISTS (SELECT FROM pg_class WHERE oid=oid_ AND relrowsecurity) THEN
      RAISE EXCEPTION 'Missing table or RLS on %',name_;
    END IF;
    FOREACH role_ IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF has_table_privilege(role_,oid_,'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
        OR has_any_column_privilege(role_,oid_,'SELECT, INSERT, UPDATE, REFERENCES') THEN
        RAISE EXCEPTION 'Unexpected % access to %',role_,name_;
      END IF;
    END LOOP;
    FOREACH op IN ARRAY ARRAY['SELECT','INSERT','UPDATE'] LOOP
      IF NOT has_table_privilege('service_role',oid_,op) THEN
        RAISE EXCEPTION 'Missing service % on %',op,name_;
      END IF;
    END LOOP;
  END LOOP;
  FOREACH name_ IN ARRAY functions LOOP
    FOR oid_ IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=name_ LOOP
      IF has_function_privilege('anon',oid_,'EXECUTE') OR has_function_privilege('authenticated',oid_,'EXECUTE')
        OR NOT has_function_privilege('service_role',oid_,'EXECUTE') THEN
        RAISE EXCEPTION 'Unexpected execution rights for %',oid_::regprocedure;
      END IF;
    END LOOP;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing function %',name_; END IF;
  END LOOP;
  RAISE NOTICE 'Verified RLS and grants for % tables and % function names',cardinality(tables),cardinality(functions);
END
$check$;
