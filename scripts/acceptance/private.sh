#!/usr/bin/env bash
# Disposable Community operator acceptance using a private local Docker socket.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${DOCKER_HOST:-unix:///var/run/docker.sock}" in unix://*) ;; *) exit 2;; esac
project="wp-private-$(openssl rand -hex 8)"
fixture=$(mktemp -d)
export POSTGRES_PASSWORD=$(openssl rand -hex 32)
export REST_DB_PASSWORD=$(openssl rand -hex 32)
export JWT_SECRET=$(openssl rand -hex 32)
export REST_JWT_SECRET=$(openssl rand -hex 32)
export SELF_HOSTED_ADMIN_EMAIL=operator@example.test
export SELF_HOSTED_ADMIN_PASSWORD="aB7!$(openssl rand -hex 16)"
printf 'services:\n  server:\n    image: wp-accept-server\n    ports: !reset []\n' > "$fixture/test.yaml"
private() {
  env -i PATH="$PATH" HOME="$HOME" DOCKER_CONFIG="${DOCKER_CONFIG:-$HOME/.docker}" \
    DOCKER_HOST="${DOCKER_HOST:-unix:///var/run/docker.sock}" GOMAXPROCS=1 COMPOSE_PARALLEL_LIMIT=1 \
    POSTGRES_PASSWORD="$POSTGRES_PASSWORD" REST_DB_PASSWORD="$REST_DB_PASSWORD" JWT_SECRET="$JWT_SECRET" \
    REST_JWT_SECRET="$REST_JWT_SECRET" SELF_HOSTED_ADMIN_EMAIL="$SELF_HOSTED_ADMIN_EMAIL" \
    SELF_HOSTED_ADMIN_PASSWORD="$SELF_HOSTED_ADMIN_PASSWORD" docker compose --env-file /dev/null -p "$project" \
    -f docker-compose.yml -f docker-compose.self-host.yml -f "$fixture/test.yaml" "$@"
}
cleanup() {
  private down --volumes --timeout 5 || return 1
  rm -f "$fixture/test.yaml"
  rmdir "$fixture"
}
trap cleanup EXIT
private up --wait --no-build --pull never --wait-timeout 100 server
account() {
  printf '%s\n' "$1" 'member@example.test' "$2" | node scripts/community-account.mjs |
    private exec -T db psql -X -U postgres -d postgres -f /community-account.sql
}
member="bC2%$(openssl rand -hex 16)"
replacement="eF4&$(openssl rand -hex 16)"
account create "$member"
account reset "$replacement"
printf '%s\n' "$SELF_HOSTED_ADMIN_PASSWORD" "$member" "$replacement" |
  private exec -T server node --input-type=module -e '
    import assert from "node:assert/strict";
    import { readFileSync } from "node:fs";
    const [admin, old, replacement] = readFileSync(0,"utf8").split("\n");
    const api = "http://127.0.0.1:3000/api/v1";
    const meta = await (await fetch(api+"/meta")).json();
    assert.equal(meta.cloudMode,false);
    assert.equal(meta.billingEnabled,false);
    for (const [email,password,status] of [["operator@example.test",admin,200],["member@example.test",old,401],["member@example.test",replacement,200]]) {
      const login = await fetch(api+"/auth/login",{method:"POST",headers:{"Content-Type":"application/json","X-Requested-With":"XMLHttpRequest"},body:JSON.stringify({email,password})});
      assert.equal(login.status,status);
      if (status !== 200) continue;
      const {token} = await login.json();
      const usage = await fetch(api+"/usage?instance=1",{headers:{Authorization:"Bearer "+token}});
      assert.equal(usage.status,200);
      assert.deepEqual((await usage.json()).instance, email.startsWith("operator") ? {accounts:2,projects:0} : undefined);
    }'
test "$(private exec -T db psql -XAtq -U postgres -c "SELECT count(*) FROM audit_logs WHERE action LIKE 'operator.account.%'")" = 2
cleanup
trap - EXIT
echo 'Passed private Compose bootstrap, offline account recovery, login, role isolation, audit and cleanup'
