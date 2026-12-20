-- Only run by the PostgreSQL entrypoint on an empty, dedicated data volume.
\set ON_ERROR_STOP on
\getenv dbpass REST_DB_PASSWORD
\getenv rootpass POSTGRES_PASSWORD
\getenv email SELF_HOSTED_ADMIN_EMAIL
\getenv pass SELF_HOSTED_ADMIN_PASSWORD
BEGIN;
SET LOCAL log_statement = 'none';
SET LOCAL log_min_error_statement = 'panic';
CREATE TEMP TABLE bootstrap(dbpass text, rootpass text, email text, pass text) ON COMMIT DROP;
INSERT INTO bootstrap VALUES (:'dbpass', :'rootpass', lower(trim(:'email')), :'pass');
DO $$
DECLARE
  cfg bootstrap%ROWTYPE;
BEGIN
  SELECT * INTO STRICT cfg FROM bootstrap;
  IF cfg.dbpass !~ '^[0-9A-Fa-f]{64}$' OR cfg.rootpass !~ '^[0-9A-Fa-f]{64}$'
     OR cfg.dbpass = cfg.rootpass THEN
    RAISE EXCEPTION 'Generate independent 32-byte hex PostgreSQL and REST database passwords';
  END IF;
  IF cfg.email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR length(cfg.email) > 254
     OR cfg.pass !~ '^[!-~]{16,72}$' OR cfg.pass !~ '[a-z]' OR cfg.pass !~ '[A-Z]'
     OR cfg.pass !~ '[0-9]' OR cfg.pass !~ '[^A-Za-z0-9]' THEN
    RAISE EXCEPTION 'Set the initial administrator email and a strong 16-72 character ASCII password';
  END IF;
END $$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE authenticator NOINHERIT LOGIN PASSWORD :'dbpass';
GRANT service_role TO authenticator;
\i /community_core_schema.sql
INSERT INTO public.users(email, name, password_hash, role, is_verified)
SELECT email, 'Administrator', extensions.crypt(pass, extensions.gen_salt('bf', 12)), 'admin', true
FROM bootstrap;
COMMIT;
