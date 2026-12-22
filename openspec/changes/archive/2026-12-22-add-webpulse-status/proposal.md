# Proposal

## Why

Visitor traffic cannot tell a customer whether their API works. WebPulse also needs a way to publish an outage and alert operators when its own API and database are unreachable.

## What Changes

- **Phase 0** records the [repository audit](../../../../docs/status/IMPLEMENTATION_AUDIT.md), [architecture and release gates](../../../../docs/status/ARCHITECTURE.md) and a local regression baseline.
- **Phase 1** adds default-off Cloud organization management, publication controls, incident and maintenance APIs and a restricted public read model. All persistence changes are additive. See the [local implementation report](../../../../docs/status/PHASE_1.md).
- **Phase 2** introduces durable scheduling, authorized HTTP(S) checks, incident detection and historical availability in a separate worker.
- **Phase 3** adds opt-in management in separately maintained dashboard surfaces and a standalone accessible public site for customer pages.
- **Phase 4** serves WebPulse infrastructure health from independent observations and storage, with operator overrides and an independent alert path.
- **Phase 5** delivers verified email subscriptions first. Signed webhooks, postmortems, verified custom domains and regional checks follow separate acceptance gates.

## Capabilities

### New Capabilities

- `status-management` governs tenant authorization, configuration, quotas and dashboard workflows.
- `status-monitoring` governs target authorization, scheduling, safe probes and availability accounting.
- `status-incidents` governs detection, recovery, manual updates and maintenance.
- `status-publication` governs publication, redaction, history and public rendering.
- `platform-status` governs owner control, diagnostics and independent failure reporting.
- `status-notifications` governs subscriber consent, dispatch, retries and delivery records.

### Modified Capabilities

None. The main OpenSpec inventory is empty. Existing analytics, access and deployment contracts remain in force.

## Impact

Later increments extend `packages/server/src`, Cloud SQL and shared contracts, add `packages/status-worker` and `packages/status-web`, and add gated routes to each dashboard. Plan for new CI coverage and isolated infrastructure. The tracker, marketing application, OAuth, billing, existing deployment projects and Community data model stay unchanged. No release, remote write, DNS change, commercial limit or provider selection is authorized by this proposal.
