# Spec Delta

## ADDED Requirements

### Requirement: Tracker CDN delivery
Public snapshots and enabled daily monitoring SHALL each check https://cdn.webpulseanalytics.tech/tracker.js as a single Tracker CDN component with ID `cdn`. Both SHALL require HTTP 200, a JavaScript media type and a bounded script containing the tracker marker. Neither SHALL execute the response or follow redirects.

#### Scenario: Script delivered
- **WHEN** the CDN serves the expected JavaScript
- **THEN** the public snapshot shows Tracker CDN as operational and an enabled daily run records one successful result for that date

#### Scenario: Incorrect asset
- **WHEN** the CDN returns a redirect, an HTML page or a script missing the tracker marker
- **THEN** the public snapshot reports partial outage and persistent invalid responses fail the daily check after its normal retries
