# Local container acceptance and independent review

Both Community and Cloud passed on the working tree of `feat/dual-deployment-phase1-config`. Keep the release on hold. This evidence covers the local source at test time and does not certify a release revision.

## What ran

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

Rebuild images after changing source. The runner clears inherited application configuration, skips the project environment file and removes its own project and volumes on exit. Keep the test roles, failure triggers and mail hook confined to this disposable stack. Check for two successful policy notices, eight pass messages per edition and one additional Cloud billing pass. Missing privileges, recursion or unexpected access fail the run.
