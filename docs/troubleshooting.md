# Local API troubleshooting

## Connection refused on port 3000

If meta, session and Google login all fail with `ERR_CONNECTION_REFUSED`, check the listener before changing OAuth settings. Vite can serve a working page while the API process is down.

```sh
curl -fsS http://localhost:3000/health
curl -fsS http://localhost:3000/api/v1/meta
```

On Windows use `curl.exe` and `Get-NetTCPConnection -State Listen -LocalPort 3000`. Confirm the owning process before freeing a port. Avoid starting the native and container servers on the same port.

### Disposable development API

From the repository root install workspace dependencies and build the tracker. Use a non-root account with PostgreSQL 17 tools including `initdb` and `pg_ctl`, PostgREST 13 and the Node `pg` module. Set `PG_BIN` to the PostgreSQL binary **directory**, `POSTGREST_BIN` to the executable and `NODE_PATH` to the external node_modules directory containing `pg` if needed.

```sh
npm --workspace=@webpulse/tracker run build
npm run dev:isolated
```

The default is Community. For Cloud fixtures use `EDITION=cloud npm run dev:isolated` in a POSIX shell or set `$env:EDITION='cloud'` first in PowerShell. This database is temporary. Stopping the process discards local accounts and events. Use [persistent self-hosting](self-host-mode.md) for retained data.

For optional Google sign-in, set `GOOGLE_CLIENT_ID` in `packages/server/.env` and the matching `VITE_GOOGLE_CLIENT_ID` in the dashboard's local environment. Restart both processes. The disposable API reads only that public client ID from the server file. Existing hosted account data will not appear in a local database.

In separate terminals run `npm run dev:v1` or `npm run dev:v2`, then `node scripts/health-check.js --url=http://localhost:3000`. Keep the API terminal open. Use one browser hostname throughout. For an independently managed local database, configure [server settings](environment-variables.md) and use `npm run dev:server` instead. If startup exits, inspect the first error in the terminal. Redact credentials before sharing logs.

| Symptom | Next check |
| --- | --- |
| Health passes, account reads fail | Health measures process liveness. Verify PostgreSQL, gateway, service credentials, schema cache and grants by checking a signed-in project read. |
| Google popup warns about window.closed | Verify the login HTTP result, authorized JavaScript origin and matching client IDs. The popup policy warning alone cannot diagnose a refused API connection. Keep browser protections enabled. |
| Repeated project overview 404 | Select All Projects, refresh the accessible list and confirm membership. Avoid reusing IDs from a different instance or a previous temporary database. |
| Container setup fails on first start | Check credential format, port collisions and database initialization status. Initialization runs once on an empty volume. Inspect and back up existing data before recovery. |
| Build or listener disappears under load | Check host memory and process exit status. Run builds and browser acceptance sequentially. |
