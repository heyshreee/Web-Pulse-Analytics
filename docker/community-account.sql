-- Operator-controlled account creation and recovery for the private Compose database only.
-- Run through the documented psql wrapper with an email and password hash on stdin.
\set ON_ERROR_STOP on
\prompt '' operation
\prompt '' email
\prompt '' password_hash
BEGIN;
SET LOCAL log_statement = 'none';
SET LOCAL log_min_error_statement = 'panic';
CREATE TEMP TABLE operator_request(operation text, email text, hash text) ON COMMIT DROP;
INSERT INTO operator_request VALUES (:'operation', lower(trim(:'email')), :'password_hash');
DO $$
DECLARE
  input operator_request%ROWTYPE;
  account uuid;
BEGIN
  IF current_database() <> 'postgres' OR to_regclass('public.plans') IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.users'::regclass
                    AND tgname = 'revoke_sessions_on_password_change' AND tgenabled IN ('O','A')) THEN
    RAISE EXCEPTION 'Expected the private Community database with session revocation';
  END IF;
  SELECT * INTO STRICT input FROM operator_request;
  IF input.hash !~ '^\$2[aby]\$12\$[./A-Za-z0-9]{53}$' OR length(input.email) > 254
     OR input.email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Invalid operator input';
  END IF;
  IF input.operation = 'create' THEN
    INSERT INTO public.users(email, name, password_hash, role, is_verified)
      VALUES (input.email, 'Local user', input.hash, 'user', true) RETURNING id INTO STRICT account;
  ELSIF input.operation = 'reset' THEN
    UPDATE public.users SET password_hash = input.hash, reset_token = NULL, reset_token_expires_at = NULL,
      otp_code = NULL, otp_expires_at = NULL
      WHERE email = input.email AND is_verified RETURNING id INTO STRICT account;
  ELSE
    RAISE EXCEPTION 'Expected create or reset';
  END IF;
  INSERT INTO public.audit_logs(action, target) VALUES ('operator.account.' || input.operation, account::text);
END $$;
COMMIT;
