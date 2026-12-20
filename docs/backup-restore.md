# Community backup and recovery

Use the `wp` shell function from [self-host setup](self-host-mode.md). Run these commands from the checkout in a POSIX shell on a private host. Set `BACKUP_DIR` to an existing encrypted directory outside the checkout. Restrict access to the operator and confirm there is enough disk space.

```sh
(
  set -eu
  umask 077
  : "${BACKUP_DIR:?Set an encrypted backup directory}"
  snapshot=$(mktemp -d "$BACKUP_DIR/webpulse-XXXXXXXX")
  wp exec -T db pg_dump -U postgres -d postgres -Fc > "$snapshot/database.dump"
  wp exec -T db pg_restore --list < "$snapshot/database.dump" > /dev/null
  (cd "$snapshot" && sha256sum database.dump > SHA256SUMS)
  echo "$snapshot"
)
```

A readable archive list only checks the catalog. Record the source revision, image versions, database roles and grants, migration history, and counts by table at the snapshot boundary. Keep role provisioning, protected configuration and uploaded media recoverable separately. The database dump includes sensitive application data. Never put it in Git or release evidence.

## Recovery drill

1. Provision a **separate isolated recovery host** with matching PostgreSQL, extensions and required roles. Disable email, external deliveries, billing and public ingress. Use a private copy of the snapshot and verify `sha256sum -c SHA256SUMS` in its directory.
2. On that recovery host only, set `SNAPSHOT` to the verified directory. Use a fresh database name and stop if it already exists. The example below targets the isolated Compose database container.
   ```sh
   wp exec -T db createdb -U postgres -T template0 wp_rehearsal &&
     wp exec -T db pg_restore -U postgres -d wp_rehearsal --exit-on-error --single-transaction < "$SNAPSHOT/database.dump"
   ```
3. Compare counts for users, account sessions, projects, memberships, events and usage. Compare usage sums per project and month. Verify RLS, function grants and triggers. For a Cloud rehearsal also reconcile payment and subscription ledgers.
4. Point a separate, isolated PostgREST and API at the restored database. Check authenticated project reads and denied access with synthetic accounts. Verify media recovery and record recovery duration. Retain the original volume until recovery and write reconciliation are approved.

The synthetic regression `node --test scripts/test-backup-restore-postgres.mjs` needs PostgreSQL client and server tools in `PG_BIN` and the Node `pg` module. It cannot establish that your actual snapshot is recoverable.
