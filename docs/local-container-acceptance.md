# Local container acceptance and independent review

## 20 December 2026 — PASS

**Acceptance exit 0 · Cleanup exit 0 · Launcher exit 0.** After rebuilding the frontend, tracker and server sequentially, one uninterrupted `bash scripts/acceptance/run.sh` covered fresh Community, fresh Cloud and upgraded Cloud from 14:44:14 to 14:50:41 UTC (387 seconds). All three passed eight application groups, policy and grant checks, API and Redis restart, full recreation and persisted account identity. Both Cloud targets also passed simulated billing. The upgrade verified 37 reconciled hits and two archived rows.

The private WSL launcher sources [cleanup-cgroup.sh](../scripts/acceptance/cleanup-cgroup.sh) from the repository root. After daemon shutdown the launcher returns to its original cgroup and calls `cleanup_acceptance_cgroup` in the same Bash process that created `/sys/fs/cgroup/wp-rc-$$`. It checks that the job has drained, removes only its empty runner and BuildKit children, removes the parent and verifies absence. Unknown children or a populated group fail cleanup. No manual intervention was needed.

Independent checks confirmed identical container, volume and network inventories and absence of the private cgroup, daemon socket and PID file. Job memory peaked at 1,010,974,720 bytes and swap at 787,222,528 bytes, with zero OOM kills. Local evidence under `wp-rc20` includes `cleanup-rerun.sh`, `cleanup-rerun.log` and `cleanup-postflight.txt`.

### Earlier automatic cleanup failure, superseded

The earlier rebuild used the local working tree and sequential BuildKit builds. A single `bash scripts/acceptance/run.sh` ran from 14:33:52 to 14:40:17 UTC (385 seconds). The log `wp-rc20/confirmed-docker.log` records acceptance exit 0 and identical inventories before and after teardown. The three targets again passed all application, upgrade, grant and restart checks described below. Peak job memory was 1,012,117,504 bytes and peak swap was 715,137,024 bytes. There were no OOM kills.

The external WSL helper exited 1 after successful acceptance because BuildKit left an empty child cgroup. Waiting did not resolve it. A separate check confirmed zero processes, removed the empty child then the parent and verified both temporary job groups were absent. See `cleanup-confirmed.log`. When building under the same private cgroup, check for an empty buildkit subgroup after daemon shutdown and remove it before its parent. The corrected reproduction helper passed shell syntax verification only.

### Earlier uninterrupted run

A single `bash scripts/acceptance/run.sh` ran from 07:16:07 to 07:21:37 UTC (330 seconds) under WSL. The three images were rebuilt sequentially using BuildKit before the acceptance run. The command started fresh Community, fresh Cloud and upgraded Cloud in order. Every stack passed eight application groups, including cross-node delivery and membership eviction. Cloud also passed the simulated billing group in both installations. RLS and grant checks covered six tables and six function names in Community and twelve of each in Cloud.

All three targets passed API and Redis restarts, Redis PONG, full stack recreation, comparison of the persisted user ID and a final API health check. Each fixture volume was removed. The private daemon's container names, volumes and custom networks matched their starting inventory after cleanup. The legacy target removed the new password trigger to model a previous installation, applied both forward migrations, reconciled 30 and 7 hits into 37 and retained both archive rows. See `wp-rc20/bounded.log` in the local evidence directory.

### Reproducing the memory limit on WSL

The first unbounded retry ended during Community. Windows recorded resource exhaustion at 12:44:40 local time. The empty environment in the Compose wrapper had discarded the outer concurrency limit. The wrapper now explicitly sets serial Compose scheduling and bounds Go memory. The test-only Compose overlay limits frontend and API container memory, esbuild concurrency, PostgREST capabilities and PostgreSQL buffers.

The successful run also limited the entire private job with a temporary cgroup v2 subtree. It peaked at 1,011,187,712 bytes of memory and 751,423,488 bytes of swap. The high threshold triggered reclaim. No hard-limit events or OOM kills occurred. These are job measurements. No global memory or swap settings were changed.

Use a private daemon with the images built below and no other workloads. On a delegated Linux cgroup v2 host, run the daemon and CLI in a child of a fresh group with memory, pids and cpu enabled for its subtree. Set the parent group's `memory.high` to 960 MiB, `memory.max` to 1344 MiB and `memory.swap.max` to 1200 MiB. Use `dockerd --exec-opt native.cgroupdriver=cgroupfs --cgroup-parent="/$group"` alongside the private data root, exec root, PID file and Unix socket. Confirm all containers inherit that parent. Read `memory.peak`, `memory.swap.peak` and `memory.events` after the runner exits. Stop only the private daemon and remove the empty test group. Build images separately before applying the runtime budget.

## Earlier individual retries on 19 December 2026

The uninterrupted command failed when WSL stopped during Cloud. The runner used a private daemon, disk-backed storage, Unix socket, BuildKit 0.30.1, Docker 29.1.3 with overlayfs and Compose 2.40.3. All three images were rebuilt from the working tree. The frontend image is 688 MB, tracker builder 739 MB and server 488 MB as reported by the daemon.

| Target | Application and policy checks | API, Redis and full stack restart | Evidence |
| --- | --- | --- | --- |
| Community | PASS, eight flow groups | PASS, original account ID | current.log, through Community teardown |
| Cloud | PASS, eight groups and simulated billing | PASS, original account ID | current-cloud.log |
| Upgraded Cloud | PASS, same checks and 37 reconciled hits with two archived rows | PASS, original account ID | current-upgrade.log |

The first frontend install ended during npm ci. An install attempt without that image stopped with `No such image: wp-accept-frontend:latest`. The revised Dockerfile caches workspace manifests separately, scopes the install, limits npm concurrency and heap, and clears the npm cache in the same layer. Windows reported a 16,442,789,888-byte commit limit. Commit reached 16,095,887,360 bytes on a retry. WSL reported 7,593 MiB RAM, 2,048 MiB swap and 949 GiB free on the build filesystem. The working context was about 44 MB. WSL stopped during image unpack and later during tracker installation. Cached sequential retries completed both stages. Windows reported resource exhaustion during the session, but no contemporaneous Linux OOM message proved a specific cause for each stop. No machine-wide memory settings changed.

The final server rebuild included the password update's timestamp guard. The combined `bash scripts/acceptance/run.sh` then exited 1 during fresh Cloud. Its last line was `Passed project creation, isolation, membership, discovery and denied writes`. A separate PowerShell status check failed with `The paging file is too small for this operation to complete. (0x800705AF)`. The Docker log contains no fatal diagnostic for that interruption. The isolated Cloud run cleaned up the interrupted Compose project, completed all checks and shut down the daemon at 18:01:47 UTC.

The runner retains its project-scoped database volume across a full stack recreation and compares the fixture account ID. Final cleanup removes the disposable volume. Do not use a production daemon. Reproduce on a clean Linux host with enough memory and disk for three sequential builds, including layer export. Use a dedicated Unix socket, Node 22+, OpenSSL, Compose and BuildKit. Run from the repository root with empty test-only Docker configuration.

```bash
set -euo pipefail
export DOCKER_BUILDKIT=1 COMPOSE_PARALLEL_LIMIT=1 GOMAXPROCS=1 GOGC=25
docker build --target builder -t wp-accept-tracker -f packages/server/Dockerfile .
docker build --target runtime -t wp-accept-server -f packages/server/Dockerfile .
docker build -t wp-accept-frontend -f docker/frontend.Dockerfile .
for image in postgres:17-alpine postgrest/postgrest:v13.0.7 nginx:alpine redis:7-alpine; do
  docker pull "$image"
done
bash scripts/acceptance/run.sh
```

To isolate each target on a small machine, run the same script once with each of `community`, `cloud` and `upgraded-cloud` as the sole argument. The complete check set for each target remains in effect. Do not infer an overall pass from one target.

## Historical run on 19 December 2026

Docker Engine 29.1.3 and Compose 2.40.3 ran the current working tree in WSL using Node 24.24.0 Alpine, PostgreSQL 17.12, PostgREST 13.0.7 and Redis 7.4.12. Each isolated stack used 11 containers, including a second API node. The runner exited successfully.

| Database | Application groups | Policy and grant checks | Simulated checkout |
| --- | --- | --- | --- |
| Fresh Community | 8 passed | 6 tables and 6 function names | Disabled |
| Fresh Cloud | 8 passed | 12 tables and 12 function names | Passed |
| Repaired legacy Cloud fixture | 8 passed | 12 tables and 12 function names | Passed |

The repair conserved 37 events and archived both source rows. All three stacks passed a policy check with a synthetic identity. The separate Community Redis check admitted three of twenty concurrent requests and kept the ingestion budget independent. The test daemon had zero remaining containers, volumes and custom networks after teardown.

The first WSL attempts exhausted host memory. The successful run used disk-backed Docker storage and memory limits on the build and container groups. The unpacked Docker tools also required the matching xtables extension directory for internal DNS. These changes were confined to the temporary test environment. Email and payment delivery used local fixtures. Production was untouched.

## Earlier runs

Docker Engine 29.1.3 and Compose 2.40.3 ran in a dedicated WSL environment. The server, tracker builder and frontend images were rebuilt with Node 24 Alpine. The original runs used ten containers per edition, with a fresh PostgreSQL 17 database in memory, PostgREST 13.0.7, an Nginx REST gateway, the persistent API, the reverse proxy, Redis, the tracker CDN, V1, V2 and marketing. In that setup only Community used Redis for local rate limits. The two runs used separate fresh schemas and ephemeral signing keys. The internal network isolated application traffic.

The smaller Community proxy and Redis smoke check also passed. Loopback health and metadata reported a healthy Community API with billing disabled. Exactly three of twenty concurrent requests passed a limit of three, and the ingestion counter remained separate.

| Acceptance check | Community | Cloud |
| --- | --- | --- |
| Gateway, proxied health, V1 and V2 HTML, pricing and both tracker sources | Pass | Pass |
| Registration, local verification code, login, session, logout, password reset and replay rejection | Pass | Pass |
| Metadata, held order returning 503 and edition-specific billing routes | Pass | Pass |
| Anonymous and authenticated REST denial on list_accessible_projects, unrelated project hidden under simulated SELECT grants | Pass | Pass |
| Owner creation, private project isolation, invitation, shared discovery, viewer write denial, removal and project deletion | Pass | Pass |
| V2 access for both Community users, Nano project cap and V2 denial for the Cloud Nano viewer, Pro owner access | Pass | Pass |
| Page views, duplicate suppression, custom event, shared analytics, usage counts and CSV | Pass | Pass |
| Executing the CDN bundle and observing the second page view in the dashboard API | Pass | Pass |
| API key creation, failed rotation and revocation, successful rotation and revocation, hidden hashes | Pass | Pass |
| Failed member deletion, invitation privacy in member lists, activity and live events, eviction on retry and denied rejoin | Pass | Pass |

The test uses real HTTP, WebSocket, PostgREST and SQL. Test-only mail delivery captures verification and reset data in memory-backed storage. The Cloud owner's Pro plan comes from a local fixture. Database triggers force the first two key updates and first membership deletion to fail. The API must report 503, leave the prior access intact and allow retry. The policy probe temporarily grants read access inside a rolled-back transaction. Both runs printed the successful identity check without recursion warnings.

The tracker used a minimal browser context inside Node. Dashboard HTML readiness and analytics API values were checked separately. A browser clicking through the entire live stack, real email, OAuth, provider settlement, production grants, multi-node socket races, restore drills and hosted CI remain outside this run.

## Independent review

A separate read-only Codex reviewer inspected local source and tests, then checked the changes again. The implementing agent ran the tests. This is an internal review. No external auditor or production service participated.

| Finding | Result |
| --- | --- |
| High priority. Failed member deletion could report success and an already joined socket could retain access. | Confirmed the deleted row, evicted project room membership, added recurring validation and rechecked after join. Verified the failure and retry paths with an open socket. |
| High priority. Key revocation could report success or rotation could proceed after a failed update. | Required a matching active row and a confirmed update before success or replacement. Verified the two forced failures and successful retries. |
| Pending invitation addresses visible to nonowners | Restricted pending lists to owners, removed invitation details from shared live messages and filtered historical invitation actions for nonowners. |
| Browser configuration checks skipped without an explicit stage | Applied secret-name checks before the stage check. Excluded npm configuration from Docker build contexts. |

### Follow-up implementation and rerun

The following changes came after the independent review. Both ten-container editions passed the expanded suite.

| Scenario | Observed result |
| --- | --- |
| Two invitations for the same normalized email | One created, one conflict |
| Two requests for the last Cloud Pro seat | One created, one denied. Community has no commercial seat cap |
| Final invitation update suppressed after member insertion | HTTP 503, no shared project visible, invitation still pending |
| Two concurrent accepts and a later replay | Exactly one acceptance, inactive responses for the others |
| Concurrent accept, reject and owner revocation | Exactly one terminal result. Stored status and project access matched the winner |
| Replacement key insertion fails | HTTP 503, only the original key remains and its revocation timestamp stays empty |
| Concurrent rotation of the same key | One replacement, one 404 and exactly one active key before final revocation |

The service-only invitation function locks the project, verifies the actor and invitation state, and checks the locked owner's plan and custom limits against the snapshot used by the server. Creation reserves seats including unexpired invitations. Acceptance writes membership and the terminal state in one transaction. Key rotation uses a conditional update and a required replacement insert in a single transaction. Only hashes and prefixes enter the rotation function.

Project activity now uses a room per membership UUID and a separate owner room. Each broadcast reads currently active memberships. Delayed joins and missed evictions cannot subscribe the old room to new activity after removal, including when the same person returns with a new membership. A deterministic server test paused a join, changed membership and verified delivery stopped. Another pending authorization was cancelled by a leave. The container test verified eviction and denied rejoin on a real socket.

### Limits of this evidence

The original transaction tests used one API instance. The distributed follow-up below uses two. An event already authorized and in flight before removal cannot be recalled. The active member lookup adds one database read per live project activity. Local grants do not establish hosted privileges. Verify deployed grants and policies under separate approval before release. No hosted checks were made.

## Distributed follow-up

The expanded stack has eleven containers. The test gateway serves the tracker over HTTPS with a temporary certificate. The test client verifies the certificate and compares served bytes with the local bundle. Only the local build executes. The proxy sends API mutations to the first server. A real WebSocket connects directly to the second. Both use the application Redis adapter. An observer without a listener checks adapter participation and remote room occupancy. The test expects one activity event, one subscriber before removal, zero subscribers afterward, no further activity on the open socket and a denied rejoin. The test-only rate-limit transport forwards the application's Lua script to local Redis instead of a hosted REST provider.

The catalog checks cover six tables and six function names in Community, twelve of each in Cloud. They verify row-level security, table and column permissions, service access and execution permissions for every matching overload. The upgrade fixture first grants broad privileges to browser roles on the six core tables, then applies the access migration. The separate identity probe fails on recursion or unexpected visibility.

Both editions passed cross-node delivery and eviction. The first attempt timed out because a process-wide test preload held the health probe open. Running it only on the API command restored the normal health checks. The clean rerun passed without relaxing the probes.

A separate loopback-only process in the Cloud test container used the real API and local PostgREST ledger with dummy provider and email transports. It rejected an unsigned callback and another account's verification. Concurrent signed capture and buyer verification produced one paid Lite entry for INR 199. Replay added no second payment. The buyer received a PDF and the other account could not read the receipt. Both primary API nodes stayed on billing hold. No provider settlement took place.

## Repeat locally

Use a local Unix Docker socket, Compose v2, Bash, OpenSSL and Node 24. Run from the repository root in a clean copy without private files. Leave loopback ports 3000, 5173–5175, 8080 and 8088 free. The first four image pulls and npm installation require network access unless already cached. Use a dedicated local Docker configuration with no registry credentials.

```sh
docker pull postgres:17-alpine
docker pull postgrest/postgrest:v13.0.7
docker pull nginx:alpine
docker pull redis:7-alpine
docker build --target builder -t wp-accept-tracker -f packages/server/Dockerfile .
docker build -t wp-accept-server -f packages/server/Dockerfile .
docker build -t wp-accept-frontend -f docker/frontend.Dockerfile .
bash scripts/acceptance/run.sh
```

Rebuild images after changing source. The runner clears inherited application configuration, skips the project environment file and removes its own project and volumes on exit. Keep the test roles, failure triggers and mail hook confined to this disposable stack.

The runner starts three independent stacks in sequence. Community and Cloud use their fresh schemas. The third stack recreates legacy Cloud tables inside an empty, temporary PostgreSQL container and applies the pending accounting repair before PostgREST starts. It checks that two monthly rows totaling 37 become a single row with both originals archived. Never run the fixture SQL against an existing installation.

Expect three successful policy notices, eight application pass messages per stack and a simulated billing pass for each Cloud stack. The application checks include V1 and Beta requests from the same hostname on separate ports, owner project detail, and exact usage after duplicate and custom events. Missing privileges, recursion or unexpected access fail the run.
