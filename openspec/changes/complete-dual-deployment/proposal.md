# Complete the Community and Managed Cloud rollout plan

## Why

Phase 6.5 completed shared-project discovery in both dashboards. Both editions need repeatable acceptance checks and a release path that protects existing accounts, usage and billing records.

## What Changes

- Phase 7 aligns public links, documentation, pricing and promotion visibility with deployment configuration.
- Phase 8.1 completes self-host configuration, Docker Compose and tracker verification.
- Phase 8.2 adds dual-mode CI coverage and runs repository-wide checks.
- Phases 8.5–9.5 cover independent review, transactional access changes, cross-node sockets, local database permissions and isolated payment settlement.
- Phase 10 records prerequisites, recovery and rollback. Phase 11 tracks hosted SQL and rollout separately from live billing.

## Capabilities

### New Capabilities

- `edition-aware-marketing` covers public navigation, edition guidance, pricing and promotion visibility.
- `self-host-runtime` covers custom origins, local services and tracker routing.

### Modified Capabilities

None in this fresh OpenSpec root.

## Impact

The API, both dashboard builds, marketing, tracker, database functions, environment checks, Compose and CI are in scope. The owner approved the development merge and a gated release to main. Require successful checks and verified backup restoration before applying the hosted Cloud migrations. Verify database permissions and API readiness before promoting deployments. Keep automatic deployment holds in place and live billing disabled.
