# status-release Specification

## Purpose

Give operators repeatable evidence that WebPulse Status survives failures and can be activated or withdrawn safely.

## Requirements

### Requirement: Recovery evidence
Verification MUST cover two API processes, Redis loss and recovery, worker interruption, denied network access, bounded load and a real disposable database restore that preserves subscriber and delivery identity.

#### Scenario: Recovering queued work
- **WHEN** a backup containing queued notifications is restored separately
- **THEN** the restored system preserves job IDs, encrypted destinations and role isolation and recognizes uncertain attempts

#### Scenario: Loss of shared state
- **WHEN** the shared limiter store disappears and returns
- **THEN** protected writes fail closed during loss and both processes recover

### Requirement: Isolated preview
Preview MUST isolate data, browser origins, provider credentials and independent outage communication. Delivery MUST use a stable provider identity and treat ambiguous acceptance as uncertain.

#### Scenario: Primary service failure
- **WHEN** API, database and customer worker stop together
- **THEN** a new visitor can still read the platform outage and operator updates

### Requirement: Controlled activation
Release checks SHALL bind evidence and distinct approvals to a revision and reject missing, stale or mismatched records. Rollback MUST preserve the journal, consent and pending jobs.

#### Scenario: Missing approvals
- **WHEN** a local rehearsal succeeds without live approvals
- **THEN** the live gate remains closed and no deployment occurs

#### Scenario: Credential rotation
- **WHEN** a contact key changes during a controlled freeze
- **THEN** verification and unsubscribe links still work and a failed rotation preserves the original records
