## ADDED Requirements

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
