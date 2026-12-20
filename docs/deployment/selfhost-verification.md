# Self-Host Community Edition Verification

**Date:** 20 December 2026
**PASS** for the local Community journey, workspace checks and [fresh Docker stack](../local-container-acceptance.md). Production operations remain on hold.

## Configuration Summary

- `CLOUD_MODE=false`
- `WP_MANAGED=false`
- `BILLING_ENABLED=false`
- `BILLING_HOLD=true`
- Fresh empty database bootstrap: `supabase/community_core_schema.sql`
- Commercial quotas disabled; V1 and V2 both accessible; operational rate limiting enabled.

## Verification Evidence

- The server passed 135 tests with `CLOUD_MODE=false`. The repository lint and typecheck commands passed.
- The [local browser run](browser-acceptance.md) exercises both dashboards and visible WebSocket recovery. The [combined Docker run](../local-container-acceptance.md) verifies persisted sessions and account identity on the disposable database volume. The fresh schema includes transactional credential revocation.
- Commercial billing routes return `503 BILLING_DISABLED` even if test credentials are provided.
- Workspace & static gates: `verify-workspace.js`, `check-env.js --mode=example`, `check:syntax`, `check:migrations`, `@webpulse/tracker` build all PASS.
- Frontend builds (with `GOMAXPROCS=1 GOGC=25 NODE_OPTIONS=--max-old-space-size=1536`): `webpulse-v1` PASS, `webpulse-v2` PASS, `webpulse-marketing` PASS.
- Prior 11-container Docker acceptance (`~/wp-local-65-8/accept/flow11.log`): all 8 Community application checks PASSED.

## Installation Commands (Docker Compose)

1. Copy `.env.example` to a private `.env` and set `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false`, `BILLING_HOLD=true`, a fresh `JWT_SECRET`, and local `SUPABASE_URL` / `SUPABASE_SERVICE_KEY`.
2. Initialize a **new empty local database** once with `supabase/community_core_schema.sql`.
3. Validate and start the stack:

```sh
docker compose --profile full config --quiet
docker compose --profile full up -d --build --wait
node scripts/health-check.js --url=http://localhost:3000
curl -fsS http://localhost:3000/api/v1/meta
```

For public HTTPS origins, build frontends with `WP_ALLOW_CUSTOM_ORIGINS=true` and explicit HTTPS URLs (`VITE_API_URL`, `VITE_SOCKET_URL`, `VITE_CDN_URL`, `VITE_V1_APP_URL`, `VITE_V2_APP_URL`, `VITE_MARKETING_URL`).

## Remaining External Checks

- Real personal mailbox delivery via Resend (test inbox verified previously).
- Real Google account consent using a client allowing both `http://localhost:5173` and `http://localhost:5175`.
- Public domain DNS TXT / well-known file propagation and external site tracker test.
