# status-management Specification

## Purpose

Give Cloud organizations a private workspace to manage service status without changing analytics access.

## Requirements

### Requirement: Organization access
Management SHALL require a valid session, enabled Cloud surface and active organization membership. Owners and admins can manage pages and private configuration. Members and viewers have read-only access to non-sensitive summaries. Project access alone confers no Status permissions.

#### Scenario: Access ends during an edit
- **WHEN** a removal commits before a queued page edit obtains authorization
- **THEN** the edit fails without changing any records

#### Scenario: Foreign or pending member
- **WHEN** a project owner without active membership requests another organization's monitor by ID
- **THEN** the response is indistinguishable from an unknown monitor

#### Scenario: Read-only role
- **WHEN** a viewer requests check targets, private notes, subscriber addresses or a mutation
- **THEN** the system denies access and returns no sensitive fields

### Requirement: Dashboard workflow
Enabled dashboards SHALL let managers select an organization, create a private page, configure branding and slug, manage components and monitors, review checks, manage incidents and maintenance, and control publication. Subscriber and notification controls SHALL appear only when available.

#### Scenario: Start a page
- **WHEN** an authorized manager saves a new page with a valid unique slug
- **THEN** it appears in that organization's overview as a draft with no invented history

#### Scenario: Disabled surface
- **WHEN** Community mode, a disabled feature or a denied Beta surface prevents access
- **THEN** management is unavailable through navigation and direct requests and existing analytics routes retain their behavior

### Requirement: Configuration integrity
The service SHALL enforce organization limits, approved probe intervals and same-page relationships on every write, validate requests, and audit configuration, incident and administrative changes without secrets.

#### Scenario: Concurrent quota use
- **WHEN** two creations compete for one remaining monitor slot
- **THEN** only one succeeds and the other returns a limit error without billing changes

#### Scenario: Invalid parent
- **WHEN** a manager links an incident to a component from another page
- **THEN** the operation fails without partial associations or notifications
