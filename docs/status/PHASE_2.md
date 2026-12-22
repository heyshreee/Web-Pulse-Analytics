# WebPulse Status • Phase 2 local verification

On 2026-12-22 the worker and API ran against disposable Cloud databases on Windows with Node 24.19, PostgreSQL 17.12 and local PostgREST. The worker is disabled by default. No hosted service was contacted for a check. Commercial quotas, deployments, billing and delivery remain unchanged.

## Changed surfaces

- `packages/status-worker` owns the CLI, scheduling loop, restricted child processes and HTTP transport. The root scripts, lockfile, workspace verifier, CI and Docker workspace inventories recognize the new package. Neither API entry point runs the worker.
- The five forward migrations from `20261222070000_status_worker.sql` through `20261222070400_status_aggregates.sql` add Cloud execution and history. The development bootstrap mirrors them. The Community bootstrap is unchanged. Shared declarations and table names live under `shared/types`.
- The server Status routers expose manager-only check history and thresholds, verification state and a published snapshot. SQL fixtures under `scripts/acceptance/status-*.mjs` cover the fresh and upgraded databases. The local API script exercises the real REST boundary.

## Operation and security

Use Node 24.19 or later on the 24 line. The worker requires explicit `WP_STATUS_WORKER_ENABLED=true` and a dedicated `WP_STATUS_DATABASE_URL`. Use a separate NOINHERIT login with only membership in the non-login `wp_status_worker` role and no direct data privileges. The connection selects that role at startup, requires certificate verification outside IPv4 loopback and rejects connection-string query options. Never supply application credentials. Use a separate supervisor for `npm run start:status-worker`. The disposable benchmark provisions and tears down its own login.

Run in a dedicated network namespace with a default-deny outbound firewall. [The nftables template](../../packages/status-worker/ops/egress.nft) reserves example addresses for a trusted resolver and database. Replace these only in a separately reviewed installation. Also deny provider-specific infrastructure and internal routes, including internally routed public prefixes. Require an independent network-policy test before any external run. The template was neither installed nor kernel-tested on Windows. Node's permission model limits child filesystem access. Each attempt receives only URL, DNS challenge, timeout and expected code. The database capability stays with the parent.

The manager places a TXT value of `webpulse-status=<challenge>` at `_webpulse-status.<exact-host>`. Challenge and renewed verification each last one hour. Every attempt requires live proof. A changed target or `POST /api/v1/status/monitors/:id/verify` rotates proof. Expiration suspends scheduling until renewal. Invalid proof, unsafe answers and DNS errors suspend HTTP and record gaps. The worker checks all A and AAAA answers, validates the connected peer before HTTP or TLS, uses the original hostname for certificate verification, and never follows redirects. Only fixed GET requests on ports 80 and 443 are permitted. The header and body budgets are 16 KiB and 64 KiB. Connect and TLS share a three-second ceiling within the configured 500–10000 ms attempt deadline.

Managers may set `failureThreshold` and `recoveryThreshold` between 2 and 20 on creation or edit. Defaults are three failures and two successes. Automatic incidents start private. Operators approve publication through the existing incident API. A target change detaches an active fault for manual review. Gaps and maintenance reset both streaks. Recovery only resolves an active incident linked to that monitor.

`GET /api/v1/status/monitors/:id/checks?limit=25` returns descending scheduled slots, sanitized outcomes, code, latency, cadence, monitor version and maintenance flag. Use `next_cursor` as the next request's `cursor`. A missed record may represent several slots. No response text, headers or resolved addresses are stored. A published history returns daily UTC totals for up to 90 calendar days across visible components. It reports raw and adjusted percentages, completed counts and missing slots. Empty denominators yield null. Overlapping predeclared windows count once, inclusive of start and exclusive of end. A current operational summary requires fresh, verified successes for every visible component and its monitors. Each observation must match the current version and be at most two intervals old.

## Alerts, restart and replay

- Check loopback `/health/live` and `/health/ready` on port 9310 or `WP_STATUS_HEALTH_PORT`. Investigate absent liveness immediately and failed readiness lasting 30 seconds. The worker logs aggregate queue, gap and connection counts approximately once per minute. Never include target URLs, proof or lease tokens in alerts.
- Alert on missing heartbeats for two minutes, oldest queued work approaching the shortest interval, persistent pool waiters, repeated failed ticks or a rise in gap counts. Check `wp_status.health()` with the restricted worker role. Inspect sanitized outcomes through manager history to distinguish policy suspensions, worker gaps and service errors. Investigate DNS or policy issues without relaxing egress controls.
- Stop claims with SIGTERM. Shutdown aborts outstanding attempts and has a 15-second process deadline. After a crash, restart a single supervisor and watch readiness and backlog. PostgreSQL reclaims expired leases within the remaining slot. Check that the queue drains before adding capacity. A lease lasts at most 18 seconds. Infrastructure retries use jitter and stop after three attempts or the slot deadline.
- Let the scheduler resume from durable due times. Never reset due times, copy tokens, delete jobs or replay historical HTTP requests as live observations. Old tokens and edited versions cannot complete. Missed slots are counted in their original UTC hours. One unique accepted slot drives classification and both aggregate updates in the same transaction. Duplicate completion has no further effect.
- Cleanup runs approximately every minute and deletes at most 500 rows per table per pass. Only checks marked aggregated in that transaction qualify after 30 days. Hourly and daily buckets retain at least 91 days. If totals disagree, stop the affected worker, preserve the journal and compare hourly and daily sums with retained raw slots before a reviewed corrective migration. Do not infer missing data from later observations.

## Local load observations

`node scripts/benchmark-status-local.mjs` ran one synchronized wave of 64 monitors across four synthetic organizations at each cadence. The harness starts the actual CLI against an empty local database to verify readiness and permissions. It then runs the real scheduler, authorization, completion and rollup path with a 100 ms in-process response and the one-second poll delay. Cap fixtures separately verified two concurrent leases per hostname, four per organization and twelve globally. The CLI pool holds at most five connections. Active connections and waiters were sampled every 2 ms.

| Interval | Queue start → end | Oldest sampled | Drain | Checks/s | Peak active | Waiters | Cumulative checks table and indexes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 300 s | 64 → 0 | 17.66 s | 17.79 s | 3.60 | 4 | 0 | 128 KiB |
| 60 s | 64 → 0 | 17.51 s | 17.64 s | 3.63 | 4 | 0 | 160 KiB |
| 30 s | 64 → 0 | 17.43 s | 17.56 s | 3.65 | 4 | 0 | 160 KiB |

Mean stored check size was 101 bytes using `pg_column_size`. Allocation includes PostgreSQL page and index overhead. The sample excludes WAL, aggregate and job storage, backup cost, subprocess startup, network latency and TLS. It measures a short burst on this host. The 30-second wave left about 12 seconds of headroom. Sustained workloads, slower endpoints, simultaneous restarts, saturation and partition sizing still require separate capacity tests before assigning plan limits.

## Repeat locally

The final run passed 48 disposable PostgreSQL tests, one full API exercise, seven worker tests, five shared-type tests and 138 server tests in each edition. No tests were skipped. Strict OpenSpec validation, workspace and example configuration checks, syntax, all 38 static migration checks, the tracker build and applicable lint, typecheck and build scripts passed. Shared types have no build script.

Use the [Phase 1 disposable prerequisites](PHASE_1.md) and OpenSSL for ephemeral test certificates. Run the repository workspace, example environment, syntax, migrations and tracker checks. Run lint, typecheck, test and available build scripts for the worker, server and shared types with test-only credentials. Exercise the server with Cloud mode both off and on.

```sh
node scripts/test-phase35-postgres.mjs
node scripts/test-status-local.mjs
node scripts/benchmark-status-local.mjs
openspec validate add-webpulse-status --strict
```

The probes used fixture DNS, loopback servers and temporary certificates. Initial verification exposed an IPv4 denial caused by mapped-address handling, an unsafe throw in scheduler cleanup and a duplicate test binding. These were fixed. Regression coverage includes stale leases, lost proof, edits, redirects, TLS failure, private ranges, deadlines, oversized bodies, privacy, maintenance, manual incidents and rollup reconciliation. The overlapping-window fixture retained 90% raw and 100% adjusted uptime after cleanup. External targets, public DNS propagation, hosted infrastructure, Linux firewall enforcement and deployments remain untested. Dashboard, public UI, notifications and the platform observer remain later phases.
