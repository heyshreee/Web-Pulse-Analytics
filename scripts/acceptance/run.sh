#!/usr/bin/env bash
# Run only against a local Docker daemon. No project .env or client credentials are inherited.
set -euo pipefail
cd "$(dirname "$0")/../.."
# Run all targets by default. Isolated jobs may run one complete stack per VM.
editions=(community cloud upgraded-cloud)
if (( $# > 0 )); then
  case "$#:$1" in
    1:community|1:cloud|1:upgraded-cloud) editions=("$1");;
    *) echo 'Usage: bash scripts/acceptance/run.sh [community|cloud|upgraded-cloud]' >&2; exit 2;;
  esac
fi
case "${DOCKER_HOST:-unix:///var/run/docker.sock}" in unix://*) ;; *) echo 'Local Unix socket required' >&2; exit 2;; esac
export DOCKER_HOST=${DOCKER_HOST:-unix:///var/run/docker.sock}
TEST_REST_SECRET=$(node -p "require('crypto').randomBytes(32).toString('hex')")
TEST_SESSION_SECRET=$(node -p "require('crypto').randomBytes(32).toString('hex')")
export TEST_REST_SECRET TEST_SESSION_SECRET
TEST_REST_JWT=$(node --input-type=module <<'JS'
import { createHmac } from 'node:crypto';
const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const payload = encode({ alg: 'HS256', typ: 'JWT' }) + '.' +
  encode({ role: 'service_role', exp: Math.floor(Date.now()/1000) + 3600 });
console.log(payload + '.' + createHmac('sha256', process.env.TEST_REST_SECRET).update(payload).digest('base64url'));
JS
)
test -n "$TEST_REST_SECRET" && test -n "$TEST_SESSION_SECRET" && test -n "$TEST_REST_JWT" || exit 1
export TEST_REST_JWT
project=wp-test-$(node -p "require('crypto').randomBytes(6).toString('hex')")
# Trust only this run's private HTTPS endpoint for the CDN comparison.
TEST_TLS_DIR=$(mktemp -d)
trap 'rm -f "$TEST_TLS_DIR/tracker.crt" "$TEST_TLS_DIR/tracker.key"; rmdir "$TEST_TLS_DIR"' EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=gateway \
  -addext 'subjectAltName=DNS:gateway' -keyout "$TEST_TLS_DIR/tracker.key" -out "$TEST_TLS_DIR/tracker.crt"
chmod 644 "$TEST_TLS_DIR/tracker.crt"
dc() {
  # The empty environment also drops the caller's Compose parallelism limit.
  # Bound the CLI and start one container at a time on small WSL hosts.
  env -i PATH="$PATH" HOME="$HOME" DOCKER_CONFIG="${DOCKER_CONFIG:-$HOME/.docker}" DOCKER_HOST="$DOCKER_HOST" \
    COMPOSE_PARALLEL_LIMIT=1 GOMAXPROCS=1 GOGC=25 GOMEMLIMIT=128MiB \
    TEST_REST_JWT="$TEST_REST_JWT" TEST_REST_SECRET="$TEST_REST_SECRET" TEST_SESSION_SECRET="$TEST_SESSION_SECRET" \
    CLOUD_MODE="$cloud" TEST_TLS_DIR="$TEST_TLS_DIR" \
    docker compose --env-file /dev/null -p "$project" -f docker-compose.yml -f scripts/acceptance/compose.yaml \
      --profile full --profile proxy --profile redis "$@"
}
# Use service-specific grace periods, including the fixture API's shorter limit.
cleanup() { dc down --volumes --remove-orphans; }
phase_done() {
  printf 'Acceptance [%s] %s: %ds\n' "$edition" "$1" "$((SECONDS - phase_start))"
  phase_start=$SECONDS
}
finish() {
  local status=0
  cleanup || status=$?
  rm -f "$TEST_TLS_DIR/tracker.crt" "$TEST_TLS_DIR/tracker.key"
  rmdir "$TEST_TLS_DIR"
  return "$status"
}
for edition in "${editions[@]}"; do
  cloud=false
  schema=community_core_schema
  if [ "$edition" != community ]; then cloud=true; schema=development_full_schema; fi
  trap finish EXIT
  echo "Testing $edition ($schema)"
  phase_start=$SECONDS
  dc up --wait --wait-timeout 60 db
  cat scripts/acceptance/roles.sql "supabase/$schema.sql" scripts/acceptance/faults.sql | dc exec -T db psql -Xq -v ON_ERROR_STOP=1 -U postgres >/dev/null
  if [ "$edition" = upgraded-cloud ]; then
    # Reproduce the pre-bootstrap table shapes only on this run's disposable volume.
    dc exec -T db psql -Xq -v ON_ERROR_STOP=1 -U postgres <<'SQL'
DO $$ BEGIN
  IF EXISTS (SELECT FROM public.users) THEN RAISE EXCEPTION 'Expected an empty fixture'; END IF;
END $$;
ALTER TABLE public.projects DROP COLUMN is_public_shared;
DROP TABLE public.alpha_feature_usage;
ALTER TABLE public.plans DROP COLUMN allowed_origins_limit;
ALTER TABLE public.counters DROP COLUMN key;
DROP TRIGGER revoke_sessions_on_password_change ON public.users;
DROP FUNCTION public.revoke_sessions_on_password_change();
DROP INDEX public.idx_usages_project_month_unique;
ALTER TABLE public.usages DROP COLUMN user_id, DROP COLUMN count, DROP COLUMN period;
INSERT INTO public.users(email) VALUES ('legacy@example.test');
INSERT INTO public.projects(user_id,owner_id,name,tracking_id)
  SELECT id,id,'Legacy','trk_legacy_fixture' FROM public.users;
INSERT INTO public.usages(project_id,month,views)
  SELECT id,'2026-11',v FROM public.projects CROSS JOIN (VALUES (30),(7)) AS sample(v);
SQL
    dc exec -T db psql -Xq -1 -v ON_ERROR_STOP=1 -U postgres < supabase/migrations/20261219101752_reconcile_legacy_accounting.sql
    dc exec -T db psql -Xq -1 -v ON_ERROR_STOP=1 -U postgres < supabase/migrations/20261220070800_revoke_sessions_on_password_change.sql
    dc exec -T db psql -Xq -v ON_ERROR_STOP=1 -U postgres <<'SQL'
DO $$ BEGIN
  IF (SELECT count(*) FROM public.usages) <> 1 OR
     NOT EXISTS (SELECT FROM public.usages WHERE views=37 AND count=37 AND period='2026-11') OR
     (SELECT count(*) FROM public.usage_merge_history) <> 2 THEN
    RAISE EXCEPTION 'Legacy usage reconciliation failed';
  END IF;
END $$;
SQL
  fi
  dc exec -T db psql -Xq -v ON_ERROR_STOP=1 -U postgres < scripts/acceptance/permissions.sql
  dc exec -T db psql -Xq -v ON_ERROR_STOP=1 -U postgres < scripts/acceptance/policy-check.sql
  phase_done "Database setup and policies"
  dc up --wait --wait-timeout 150 --no-build --pull never
  phase_done "Stack startup"
  dc exec -T -e NODE_OPTIONS= -e NODE_EXTRA_CA_CERTS=/tmp-tracker.crt -e TEST_REST_SECRET="$TEST_REST_SECRET" server node --input-type=module < scripts/acceptance/flows.mjs
  if [ "$cloud" = true ]; then
    dc exec -T -e NODE_OPTIONS= server node --input-type=module < scripts/acceptance/billing.mjs
  fi
  owner_id() {
    dc exec -T db psql -XAtq -v ON_ERROR_STOP=1 -U postgres -c "SELECT id FROM public.users WHERE email='member@example.test'"
  }
  before=$(owner_id)
  test -n "$before"
  phase_done "Application checks"
  dc restart server
  dc up --wait --wait-timeout 150 --no-build --pull never
  phase_done "API restart"
  dc restart redis
  dc up --wait --wait-timeout 150 --no-build --pull never
  test "$(dc exec -T redis redis-cli ping)" = PONG
  phase_done "Redis restart"
  dc down
  phase_done "Stack shutdown"
  dc up --wait --wait-timeout 150 --no-build --pull never
  test "$(owner_id)" = "$before"
  dc exec -T server node -e "fetch('http://127.0.0.1:3000/health').then(r=>{if(!r.ok)process.exit(1)})"
  echo "Passed API, Redis and full stack restart with persisted user for $edition"
  phase_done "Stack restart and persistence"
  if [ "$edition" != "${editions[-1]}" ]; then cleanup; fi
done
finish
trap - EXIT
