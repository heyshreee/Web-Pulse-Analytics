# Design

## Context

The API exposes deployment capabilities through /api/v1/meta. V1 and V2 already consume this endpoint. Marketing uses configured destinations and server capabilities. CI already provisions Redis for rate-limit checks.

## Goals / Non-Goals

Keep public guidance accurate in both editions and make local verification reproducible. Preserve dashboard isolation, existing deployment holds and the dependency-free tracker. Track production rollout independently from implementation and preserve the billing hold.

## Decisions

- Resolve destinations from validated frontend origins. Use runtime capabilities for commercial actions so stale build settings cannot override a billing hold.
- Compare public plan data with shared constants. Keep general edition information available when metadata fails.
- Retain strict Cloud validation by default. Exercise custom origins separately with dummy values and local fixtures.
- Use separate server test configurations for both modes. Preserve existing Redis checks and run heavy workspace gates sequentially to limit memory use.

- Lock project invitation decisions and seat reservations in PostgreSQL. Revoke and replace a key in a single transaction. A failed final write must roll back the first.
- Authorize Socket.IO subscriptions by membership UUID. Broadcast to active memberships and propagate room removal over Redis. Check delivery and eviction on different API instances.
- Verify server-only access using anonymous, authenticated and service database roles. Test inherited grants during upgrades. Keep live charges locked even when the production configuration is complete.

## Risks / Trade-offs

A working Cloud build can mask a hardcoded origin. Intercept requests during custom-host tests and check navigation as well as tracker requests. A successful Compose configuration check alone cannot establish connectivity, so record runtime smoke results separately.

## Migration Plan

Validate fresh schemas and an upgrade snapshot. Submit the branch to development. Before any hosted rollout, verify checks, backup restoration and the migration ledger. Follow the [release runbook](../../../docs/deployment/dual-release.md) for Cloud functions, grants, cache refresh, API and client cutover. Keep traffic on the prior compatible build until its replacement has all required functions. Preserve records on rollback and keep live activation separate.
