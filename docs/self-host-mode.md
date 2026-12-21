# Self-host a Community instance

[Check Cloud and Community locally and on deployed hosts](manual-testing.md).

Use Docker Compose v2 on a private host with free loopback ports 3000, 5173–5175 and 8080. This setup uses your own PostgreSQL 17 volume, PostgREST and private gateway. No managed Supabase project or payment account is needed. Images and build dependencies require registry access or a local cache.

## First start

1. In a clean checkout create a private root `.env` with owner-only access. Keep unrelated Cloud credentials out of the shell and file. Set `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` and `BILLING_HOLD=true`.
2. Set `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` and `JWT_SECRET` to **four independent random 32-byte hex strings** generated in a password manager. Use hex so the database URI needs no escaping.
3. Supply `SELF_HOSTED_ADMIN_EMAIL` and a unique `SELF_HOSTED_ADMIN_PASSWORD` for initialization. Use 16–72 printable ASCII characters without spaces, including upper and lowercase letters, digits and punctuation. Single-quote literal values in Compose env files to prevent interpolation. Store a protected copy separately.
4. From the repository root run the following in a POSIX shell. Use the same project name and file order on subsequent runs.

```sh
wp() {
  docker compose -p webpulse-private -f docker-compose.yml -f docker-compose.self-host.yml --profile full "$@"
}
wp config --quiet
wp up -d --build --wait
wp ps
curl -fsS http://localhost:3000/health
curl -fsS http://localhost:3000/api/v1/meta
```

Expect `cloudMode` and `billingEnabled` to be false. Sign in at [V1](http://localhost:5173) using the local account. Check database access and owned project usage in Settings. Local administrators also see total accounts and projects. Create a local project and verify the [V2](http://localhost:5175) switcher. Add a permitted test origin. Use the following snippet on that origin for a local HTTP smoke test.

```html
<script defer src="http://localhost:5174/tracker.js"
        data-api="http://localhost:3000/api/v1"
        data-site="YOUR_TRACKING_ID"></script>
```

Confirm the collector request reaches your API and the dashboard reports the visit. Remove the two bootstrap administrator variables from the environment after successful initialization and recreate the stack with `wp down` followed by `wp up -d --wait`. Preserve the named volume. Verify login again. Changing bootstrap values cannot reset an existing password. Keep database secrets stable across restarts.

## Local accounts without email delivery

On the private Compose host, verify the person's identity before provisioning a verified local account or resetting its password. Use a trusted Bash terminal with tracing disabled, Node and the workspace dependencies installed. Define `wp` as above. This operation requires database operator access and records the action and account ID in the audit log. A reset invalidates active sessions and reset tokens.

```bash
(
  set -euo pipefail
  set +x
  read -rp 'Action (create or reset) ' action
  read -rp 'Verified account email ' email
  read -rsp 'New password ' password
  echo
  read -rsp 'Repeat password ' confirmation
  echo
  [[ "$password" == "$confirmation" ]] || exit 1
  printf '%s\n' "$action" "$email" "$password" |
    node scripts/community-account.mjs |
    wp exec -T db psql -X -U postgres -d postgres -f /community-account.sql
)
```

Use the same password rules as initial provisioning. The create action grants the ordinary user role. A reset preserves the existing role. Never redirect the pipeline to a log or use a Cloud database.

## Operational boundaries

- The full profile serves development frontends. Before exposing an instance use static builds, TLS and a trusted reverse proxy as described in [Community operations](deployment/community.md). Set every origin explicitly and inspect outgoing requests for unintended hosted dependencies.
- Local password login and core analytics use the instance services. Self-service verification and emailed reset links require a mail provider. Google sign-in requires Google.
- Follow [backup and restore](backup-restore.md) before upgrading. Keep the database, REST API and gateway private. For an existing independent Supabase-compatible stack use the [base Compose instructions](deployment/community.md) instead of the override.
