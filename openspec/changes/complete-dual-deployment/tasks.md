# Dual-deployment roadmap

Work through Phase 6.5 is the baseline. Phases 7 and 8 passed local verification. See the [verification report](../../../docs/phase-7-10-verification.md), [Community guide](../../../docs/deployment/community.md) and [release runbook](../../../docs/deployment/dual-release.md).

| Completed work | Local evidence |
| --- | --- |
| Phases 1–3.5 · Configuration, entitlements and database verification | [Verification](../../../docs/phase-3-5-verification.md) |
| Phases 4–4.5 · Checkout, promotion reservations and captured-payment reconciliation | [Checkout](../../../docs/phase-4-checkout.md) and [reconciliation](../../../docs/phase-4-5-reconciliation.md) |
| Phase 5 · V1 dashboard and admin APIs | [V1 report](../../../docs/phase-5-v1.md) |
| Phase 6 · V2 dashboard | [V2 report](../../../docs/phase-6-v2.md) |
| Phase 6.5 · Shared-project discovery | [Discovery report](../../../docs/phase-6-5-shared-projects.md) |

The owner approved the development merge, release PR, hosted Cloud migrations and deployment after checks and database prerequisites pass. Keep automatic deployment holds active and live billing disabled. Use disposable databases and dummy provider credentials for tests. Hosted rollout and live billing are separate gates.

## 7. Marketing website

- [x] 7.1 Resolve navigation, footer, portal and documentation links from configured origins. Test Cloud and custom-host destinations across API, Features, Security, Community and Legal pages.
- [x] 7.2 Explain Community and Managed Cloud on pricing and help pages. Test plan names and limits against shared constants.
- [x] 7.3 Gate commercial actions on server capabilities. Test Community, held Cloud, missing metadata and eligible Cloud using fixtures.
- [x] 7.4 Verify mobile and desktop navigation, keyboard focus and installation examples. Run marketing lint, typecheck, tests and both build configurations.

## 8.1 Self-hosting infrastructure

- [x] 8.1.1 Reconcile environment examples and origin validation. Run node scripts/check-env.js --mode=example and test rejection of server secrets and unapproved origins.
- [x] 8.1.2 Document Compose settings for deployment mode, service origins, local Redis and the optional reverse proxy. Verify docker compose config with and without the proxy and smoke-test local connectivity.
- [x] 8.1.3 Verify tracker bootstrap, data-api and script-origin routing, automatic site detection and queue compatibility. Run tracker tests, build and dependency checks.

## 8.2 CI and repository verification

- [x] 8.2.1 Exercise both CLOUD_MODE values in server CI with isolated fixtures. Verify both local test runs and retain Redis checks and deployment holds.
- [x] 8.2.2 Run workspace, example environment, syntax, migration, CSS and tracker build checks plus disposable PostgreSQL tests. Record results and failures.
- [x] 8.2.3 Run available lint, typecheck, test and build scripts sequentially across all workspaces. Publish results in a local verification report with untested flows identified.

## 8.5 Independent review and changes

- [x] 8.5.1 Record the independent read-only review and follow-up findings in the [acceptance report](../../../docs/local-container-acceptance.md).
- [x] 8.5.2 Verify transactional invitations, seat reservations, key replacement and failed final writes. Check invitation privacy and member eviction.

## 9. End-to-end acceptance

- [x] 9.1 Run fresh Community and Cloud Docker stacks through PostgREST, tracker collection, analytics, sessions and shared access.
- [x] 9.2 Verify activity delivery between API nodes, eviction on removal and denial of a subsequent join.
- [x] 9.3 Exercise signed capture and concurrent verification against the disposable Cloud ledger with a dummy provider. Keep live charges disabled.

## 9.5 Security and operational checks

- [x] 9.5.1 Verify database grants, RLS and service function permissions on fresh and upgraded schemas. Include a fixture with inherited grants.
- [x] 9.5.2 Record isolated timing samples, scope and untested hosted dependencies. Check the independent production billing lock.

## 10. Release preparation

- [x] 10.1 Document SQL dependencies, billing safeguards, restore prerequisites and rollback decisions in the [release runbook](../../../docs/deployment/dual-release.md).
- [x] 10.2 Prepare the feature branch for review against development and verify deployment holds.

## 11. Hosted rollout and activation

- [x] 11.1 Verify CI, security, dependency review and CodeQL. [PR #136](https://github.com/heyshreee/Web-Pulse-Analytics/pull/136) merged at `c9acdbd`. The development and [release PR #137](https://github.com/heyshreee/Web-Pulse-Analytics/pull/137) checks passed on that revision. The release merged to main at `628021f` with the same source tree.
- [x] 11.2 Restore the encrypted application and migration ledger snapshot in isolation. Verify all 30 original table counts, the separate media backup and the migration rehearsal. Apply eight missing Cloud migrations atomically, bringing the ledger from 13 to 21 entries. Verify permissions for twelve tables and twelve function names, then check PostgREST discovery and the service role.
- [x] 11.3 Verify staged builds and promote the API, V1, Beta and marketing in order. All 13 checks on main passed, including [CI](https://github.com/heyshreee/Web-Pulse-Analytics/actions/runs/50461624325), [CodeQL](https://github.com/heyshreee/Web-Pulse-Analytics/actions/runs/50461624327) and [security](https://github.com/heyshreee/Web-Pulse-Analytics/actions/runs/50461624338). Confirm all six production domains, anonymous session handling, both dashboard CORS origins, WebSocket handshake, tracker delivery and the billing hold.
- [ ] 11.4 Obtain separate live billing approval and validate provider credentials, reconciliation and rollback before any activation.


### Production verification

The eight hosted migration statements matched the release files by SHA-256. Pre-existing application table counts were unchanged during the transaction. The post-deployment check confirmed no drop in user, session, project, membership, usage or payment counts. Keep the encrypted application archive and media backup outside source control.

The API reported Cloud mode enabled with billing and promotions disabled. Anonymous projects returned 401 and the held offers endpoint returned 503. Five sequential client health checks before rollout measured p50 409 ms and p95 1,003 ms. Five after rollout measured p50 340 ms and p95 910 ms. These small samples include network time and do not establish cold-start performance.

Anonymous Chrome checks at 390 and 1280 pixels covered both login pages, pricing and getting started. No page errors, horizontal overflow or broken local images were observed. Tracking writes and third-party requests were blocked in these checks. No real user login or provider charge was attempted. Live billing remains outside the approved release.
