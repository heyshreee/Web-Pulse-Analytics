# Community installation and operations

Community runs one persistent API, V1, V2 and the public site. The site also serves the browser tracker. Operators control storage, backups, email, retention and upgrades. Commercial quotas are disabled. API and ingestion rate limits still protect the service.

## Prepare a local installation

1. Use Docker with Compose v2. For source development use Node 24 and npm 10 or later. Allow disk for the workspace images, database, Redis volume and backups. Measure memory with one build at a time before sizing the host. No production capacity benchmark is available.
2. Start a separate local Supabase-compatible stack with PostgreSQL, PostgREST, the auth schema and standard database roles. A PostgreSQL connection string alone cannot satisfy the server client. Keep the API reachable from the server container. On Docker Desktop the host gateway is `host.docker.internal`. On Linux use a shared private network or an explicit host gateway. Never send a service key to a frontend.
3. For a **new empty local Community database** inspect and apply [community_core_schema.sql](../../supabase/community_core_schema.sql) once with the database owner. For example, from a shell with local PostgreSQL client tools, run `psql -X -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -f supabase/community_core_schema.sql` after confirming the local port. Do not replay the bootstrap over existing data. The [upgrade procedure](dual-release.md) distinguishes the Cloud baseline.
4. Create a private root environment file from [.env.example](../../.env.example). Replace placeholders only for your local services. Keep `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` and `BILLING_HOLD=true`. Supply a unique local JWT secret, local API origin in `SUPABASE_URL` and matching server-only `SUPABASE_SERVICE_KEY`. Never paste environment dumps into support reports.
5. Choose the profiles below and verify the rendered configuration with `config --quiet`. Compose does not migrate the database.

| Option | Services and settings |
| --- | --- |
| Default | API and Socket.IO on port 3000. In-memory rate limits apply per process. |
| `full` | Also starts V1 on 5173, marketing on 5174, V2 on 5175 and the standalone tracker on 8080. The development images contain a source snapshot. Rebuild after source changes. |
| `cdn` | Adds the standalone tracker without the dashboards. Use an explicit API destination when serving the script separately. |
| `redis` | Set `WP_LOCAL_REDIS_URL=redis://redis:6379` to use the private Redis service for Community API and ingestion counters. Its named volume persists across restarts. There is no published Redis port. |
| `proxy` | Nginx proxies API requests and WebSocket upgrades on loopback port 8088. Set both browser API and socket URLs to the proxy origin when using it. |

```sh
docker compose --profile full --profile redis --profile proxy config --quiet
docker compose --profile full --profile redis --profile proxy up -d --build --wait
curl -fsS http://127.0.0.1:8088/health
curl -fsS http://127.0.0.1:8088/api/v1/meta
```

Expect healthy status and false Cloud, billing and promotion flags. Verify `/tracker.js` returns JavaScript on 5174. Sign in with a local fixture, create a disposable project, open both dashboards and verify the project list. Use `docker compose --profile full --profile redis --profile proxy down` to stop the stack without deleting volumes.

## Origins and installation

Use `FRONTEND_URL`, `FRONTEND_URLS`, `V1_FRONTEND_URL`, `V2_FRONTEND_URL`, `MARKETING_FRONTEND_URL` and `BACKEND_URL` for exact authorized origins. Browser settings use `VITE_V1_APP_URL`, `VITE_V2_APP_URL`, `VITE_MARKETING_URL`, `VITE_API_URL`, `VITE_SOCKET_URL` and `VITE_CDN_URL`. Avoid mixing localhost and numeric loopback hostnames in one browser session. Keep host-only cookies unless sharing is intentional.

Use static frontend builds for a public installation. Set `WP_ALLOW_CUSTOM_ORIGINS=true` only for an isolated build outside managed hosting and provide all HTTPS origins. Keep the same API and socket origin unless the topology requires a separate socket listener. Terminate TLS on a trusted edge, restrict direct access to internal ports, forward WebSocket upgrades and review trusted proxy hops, CORS, CSP and secure cookie delivery. The included loopback Nginx configuration is HTTP only.

```html
<script defer src="https://assets.example.test/tracker.js"
        data-api="https://api.example.test/api/v1"
        data-site="auto"></script>
```

Replace the example hosts. Use the project tracking ID if automatic site matching is unavailable. Inspect the collector destination in the browser before accepting traffic. The managed CDN has its own default collector.

## Dependencies and troubleshooting

- Registration verification and password reset need email delivery. The current adapter uses Resend. SMTP is not implemented. Without delivery the API reports unavailability. Use a test mail adapter for offline acceptance and never bypass verification. Google login, Cloudinary and Telegram need separate configuration if used.
- A 503 from the limits store warrants a Redis health check. The local store is separate from distributed Socket.IO fanout. Never combine it with the HTTPS REST limit settings. Multiple API replicas require the distributed adapter, shared limits and external cleanup.
- A healthy API with failing project lists can indicate a missing database function or a misconfigured local API gateway. Verify the service role can call `list_accessible_projects`, reload the local PostgREST schema cache after migrations and check membership status.
- For a 502 check API readiness and the proxy upstream. For failed socket upgrades check the browser origin and upgrade headers. Avoid logging cookies, authorization headers and request bodies.
- Keep encrypted database backups and separate media backups. Restore into an isolated local database and verify users, sessions, projects, memberships, events and usage before an upgrade. Redis counters are transient operational state. Keep database and application backups independent.
