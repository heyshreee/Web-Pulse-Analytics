#!/usr/bin/env bash
# Run only against a local Docker daemon. No project .env or client credentials are inherited.
set -euo pipefail
cd "$(dirname "$0")/../.."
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
  env -i PATH="$PATH" HOME="$HOME" DOCKER_CONFIG="${DOCKER_CONFIG:-$HOME/.docker}" DOCKER_HOST="$DOCKER_HOST" \
    TEST_REST_JWT="$TEST_REST_JWT" TEST_REST_SECRET="$TEST_REST_SECRET" TEST_SESSION_SECRET="$TEST_SESSION_SECRET" \
    CLOUD_MODE="$cloud" TEST_TLS_DIR="$TEST_TLS_DIR" \
    docker compose --env-file /dev/null -p "$project" -f docker-compose.yml -f scripts/acceptance/compose.yaml \
      --profile full --profile proxy --profile redis "$@"
}
cleanup() { dc down --volumes --remove-orphans --timeout 5; }
finish() {
  local status=0
  cleanup || status=$?
  rm -f "$TEST_TLS_DIR/tracker.crt" "$TEST_TLS_DIR/tracker.key"
  rmdir "$TEST_TLS_DIR"
  return "$status"
}
for cloud in false true; do
  schema=community_core_schema
  if [ "$cloud" = true ]; then schema=development_full_schema; fi
  trap finish EXIT
  echo "Testing $schema"
  dc up --wait --wait-timeout 60 db
  cat scripts/acceptance/roles.sql "supabase/$schema.sql" scripts/acceptance/faults.sql | dc exec -T db psql -Xq -v ON_ERROR_STOP=1 -U postgres >/dev/null
  dc exec -T db psql -Xq -v ON_ERROR_STOP=1 -U postgres < scripts/acceptance/permissions.sql
  dc exec -T db psql -Xq -v ON_ERROR_STOP=1 -U postgres < scripts/acceptance/policy-check.sql
  dc up --wait --wait-timeout 150 --no-build --pull never
  dc exec -T -e NODE_OPTIONS= -e NODE_EXTRA_CA_CERTS=/tmp-tracker.crt -e TEST_REST_SECRET="$TEST_REST_SECRET" server node --input-type=module < scripts/acceptance/flows.mjs
  if [ "$cloud" = true ]; then
    dc exec -T -e NODE_OPTIONS= server node --input-type=module < scripts/acceptance/billing.mjs
  fi
  if [ "$cloud" = false ]; then cleanup; fi
done
finish
trap - EXIT
