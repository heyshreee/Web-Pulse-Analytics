# platform-status Specification

## Purpose

Keep WebPulse's own service status useful to visitors and responders during a failure of the analytics platform.

## Requirements

### Requirement: Independent reporting
Platform probes, incident state, operator access, alert delivery and the public status site SHALL remain usable during simultaneous loss of the WebPulse API, primary database and customer monitoring worker. Public output MUST disclose freshness and exclude internal topology, secrets and private diagnostics.

#### Scenario: Total control plane outage
- **WHEN** the API and database are unreachable and the customer worker is stopped
- **THEN** independent checks can trigger an operator alert, an operator can publish an update and a new visitor can see the outage without any of those services

#### Scenario: Lost reporting feed
- **WHEN** the platform observer stops publishing
- **THEN** the last trustworthy snapshot is labeled stale with its timestamp, or the page reports unknown if there is no trustworthy snapshot

### Requirement: Platform ownership
Only authorized WebPulse operators SHALL control platform components, incident updates, maintenance and audited manual overrides. Current known states SHALL include Operational, Degraded Performance, Partial Outage, Major Outage and Under Maintenance.

#### Scenario: Manual classification
- **WHEN** an operator classifies an ongoing incident as Major Outage
- **THEN** subsequent probes remain recorded and the override persists until expiry or explicit removal

#### Scenario: Tenant boundary
- **WHEN** a customer owner attempts to reserve the platform address or write a platform update
- **THEN** the operation is denied and the platform page is unchanged

### Requirement: Diagnostic coverage
Independent monitoring SHALL cover marketing, V1, V2, API, authentication, ingestion, database and non-financial billing health. Restricted diagnostics SHALL distinguish process liveness from dependency readiness and preserve existing health responses.

#### Scenario: Dependency loss
- **WHEN** the API process is running but a required database check fails
- **THEN** liveness succeeds, readiness signals unavailability and public output contains no dependency credentials or diagnostic payload

#### Scenario: Safe observations
- **WHEN** monitoring checks authentication, ingestion and billing
- **THEN** no customer session, analytics event, usage charge or payment is created and unavailable signals are marked unknown

### Requirement: Discoverable platform overview
The marketing footer SHALL link to https://status.webpulseanalytics.tech/. The platform page SHALL display overall health, observation time, scope and textual service states in a responsive grid with active reports above services.

#### Scenario: On-demand checks
- **WHEN** a visitor opens Status from marketing and only public checks exist
- **THEN** the page identifies checked services, explains missing coverage and offers no invented uptime, incident history or subscriptions

#### Scenario: Published reports
- **WHEN** a verified feed supplies incidents and history
- **THEN** active reports precede services and visitors can review recorded uptime, past incidents and maintenance

#### Scenario: Stale observations
- **WHEN** previously successful checks are stale
- **THEN** the page identifies the old observation time and does not claim current success
