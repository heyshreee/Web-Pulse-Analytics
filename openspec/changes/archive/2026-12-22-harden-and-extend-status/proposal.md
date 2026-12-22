# Proposal

## Why

WebPulse Status has a working local implementation. Operators still need repeatable recovery evidence and controlled release steps. Existing HTTP checks also cannot identify upcoming certificate expiry or validate a rendered page.

## What Changes

- Exercise Phase 6 distributed recovery, egress isolation, backups and capacity on isolated fixtures.
- Package Phase 7 preview services and validate independent reporting, browser access and mail transport.
- Prepare Phase 8 release gates, credential rotation, recovery and exact revision checks.
- Rehearse Phase 9 staged rollout and rollback. Keep live execution separately tracked and subject to owner approvals.
- Add Phase 10 certificate, DNS, TCP and synthetic checks, additional region coverage and routed notification integrations.

## Capabilities

### New Capabilities

- `status-release` governs recovery, isolation, preview and staged activation.
- `status-diagnostics` governs opt-in extended monitoring and alert routing.

### Modified Capabilities

None. The original Status change is still open.

## Impact

Adds operator tools, worker code, tests, documentation and isolated fixtures. Existing customer scheduling, the public read model, both API entry points and the independent observer must continue working with the new features disabled. No automatic push, migration, public routing change or release.
