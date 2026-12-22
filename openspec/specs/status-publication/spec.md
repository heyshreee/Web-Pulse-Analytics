# status-publication Specification

## Purpose

Let customers publish a branded service history while retaining control of which information leaves their organization.

## Requirements

### Requirement: Explicit publication
Public reads SHALL return only published pages and approved public components, aggregate history, maintenance and incident fields. Private monitors, raw checks, notes, credentials and subscriber information MUST stay private across all representations, including derived totals, metadata and cached responses.

#### Scenario: Hidden outage
- **WHEN** a hidden component fails on an otherwise healthy page
- **THEN** public health and history reflect only visible components and disclose no hidden incident details

#### Scenario: Withdrawal
- **WHEN** a page is unpublished, archived or renamed
- **THEN** subsequent reads of its old publication return the same unavailable response as an unknown page, including through previously populated caches

### Requirement: Public experience
The public site SHALL render independently of the dashboard, provide responsive light and dark views with accessible text labels, branding, metadata, overall and per-component health, 90-day history, active and resolved incidents, timestamped updates, scheduled maintenance and last observation time.

#### Scenario: First visit
- **WHEN** a visitor opens a published page on a phone without an account
- **THEN** the visitor can read status and browse prior incidents without signing in or relying on color alone

#### Scenario: Stale observations
- **WHEN** a published page is still authorized but observations are older than the freshness limit
- **THEN** it displays the observation time and a stale warning and makes no current operational claim

### Requirement: Bounded public access
Public endpoints SHALL rate-limit requests and bound history queries by page, time window and pagination. Customer content SHALL be rendered as inert data.

#### Scenario: Page traversal
- **WHEN** a reader requests a second incident page with a cursor from a different page
- **THEN** the request fails without exposing either tenant's private data

### Requirement: Custom domains
A custom hostname SHALL serve one published page only while its ownership and secure routing are verified.

#### Scenario: Ownership lost
- **WHEN** verification expires or a domain is detached
- **THEN** the hostname stops resolving to that page through the service and reassignment requires fresh verification
