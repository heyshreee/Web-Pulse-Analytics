# Extended status diagnostics

## Purpose

Allow operators to monitor verified services beyond HTTP response codes and route changes to selected integrations.

## ADDED Requirements

### Requirement: Verified extended checks
Opt-in checks SHALL assess certificate lifetime, DNS records, TCP reachability and browser-rendered content for explicitly configured and verified HTTPS hosts. Checks MUST bound time and network scope, reject private destinations and omit private page content from results.

#### Scenario: Ownership loss
- **WHEN** ownership proof disappears or any answer is unsafe
- **THEN** the check withholds network access to the target and reports a coverage gap

#### Scenario: Synthetic check
- **WHEN** a page attempts a redirect or secondary connection
- **THEN** the browser cannot send it and only the configured single-page assertion can succeed

### Requirement: Regional signals and integration routing
Operators SHALL be able to configure at least three distinct regions and route confirmed failures and recoveries to selected notification integrations with durable event identity.

#### Scenario: Partial coverage
- **WHEN** one region reports failure and the remaining regions are unavailable
- **THEN** the result is inconclusive and no outage is declared

#### Scenario: Consistent reports
- **WHEN** a majority confirms failure and later recovery
- **THEN** each transition queues one notification per configured integration even if a region repeats a report
