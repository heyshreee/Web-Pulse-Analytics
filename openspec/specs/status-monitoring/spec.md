# status-monitoring Specification

## Purpose

Measure availability independently of visitor traffic and keep scheduled HTTP requests within authorized network boundaries.

## Requirements

### Requirement: Authorized destinations
Customer probes SHALL use only verified HTTP or HTTPS targets with current proof of control. Each attempt MUST validate every resolved IPv4 and IPv6 address, connect only to an approved address, reject private, reserved, metadata, loopback and link-local destinations, and refuse redirects and credentials.

#### Scenario: Unsafe resolution
- **WHEN** any answer is forbidden, including an IPv4-mapped IPv6 address, or the connected peer differs from the validated address
- **THEN** no HTTP request is sent and a sanitized policy failure is recorded

#### Scenario: Redirection
- **WHEN** the target returns a redirect
- **THEN** the worker records the original response without contacting the new destination

#### Scenario: Authorization lapses
- **WHEN** ownership proof expires or a target is changed without fresh authorization
- **THEN** probes are suspended and the manager sees a verification requirement

### Requirement: Bounded independent checks
The service SHALL enforce per-tenant, per-host and overall concurrency, request and response limits and connection and total deadlines. It SHALL record scheduled time, observation time, result and latency against expected response codes without retaining raw bodies.

#### Scenario: Quiet service
- **WHEN** a site with zero visitors returns an expected code within limits
- **THEN** the probe succeeds without generating an analytics event

#### Scenario: Overrun
- **WHEN** a request times out or exceeds its byte budget
- **THEN** the attempt terminates, releases capacity and records the failure category

### Requirement: Restart safety
Each scheduled observation SHALL contribute at most one result and one set of downstream effects. Interrupted work SHALL resume with bounded retries and obsolete work SHALL be discarded.

#### Scenario: Worker crash and duplicate completion
- **WHEN** a replacement finishes an expired job and the original worker reports late
- **THEN** only the current completion counts toward uptime and incident thresholds

### Requirement: Availability accounting
History SHALL expose raw and maintenance-adjusted ratios of successful to eligible completed observations. Only adjusted counts exclude scheduled maintenance. Missing observations and worker faults MUST be distinguishable from target failures and successes.

#### Scenario: Window with maintenance
- **WHEN** nine successes and one failure occur and only the failure falls within scheduled maintenance
- **THEN** raw uptime is 90% and adjusted uptime is 100%

#### Scenario: No coverage
- **WHEN** a period has no eligible observations
- **THEN** the value is unavailable and coverage gaps remain visible

### Requirement: Regional observations
When regional monitoring is enabled, the service SHALL report coverage by region and apply a documented quorum before counting a scheduled slot as a global failure. A missing region MUST remain distinguishable from a failed target.

#### Scenario: Regional disagreement
- **WHEN** a two-region failure quorum applies and one region reports a timeout while the other succeeds
- **THEN** the regional failure is visible and the slot does not advance a global failure streak
