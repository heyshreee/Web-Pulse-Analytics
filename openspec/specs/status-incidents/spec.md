# status-incidents Specification

## Purpose

Convert sustained service failures into an ordered incident history while keeping operators in control of public messages.

## Requirements

### Requirement: Detection and recovery
The system SHALL require configurable consecutive failures greater than one to open an automatic incident, deduplicate by monitored fault and require consecutive successful checks for verified recovery. A gap SHALL interrupt a streak.

#### Scenario: Transient and sustained failures
- **WHEN** the threshold is three and a failed check is followed by success and then four failures
- **THEN** there is no incident for the first failure and exactly one incident opens on the third consecutive failure

#### Scenario: Interrupted recovery
- **WHEN** two successes are required and a failing monitor reports success, failure, success, success
- **THEN** the incident remains open through the first three results and resolves on the last

### Requirement: Operator timeline
Authorized managers SHALL be able to open manual incidents, select Minor, Major or Critical severity, specify affected components, progress through Investigating, Identified, Monitoring and Resolved, and record ordered public updates, private notes, start and resolution times and delivery state. Automatic recovery MUST preserve independent manual incidents.

#### Scenario: Manual response
- **WHEN** a manager creates an incident before a check fails and a later probe succeeds
- **THEN** the incident stays open until a manager resolves it and the timeline retains its original start

#### Scenario: Publication control
- **WHEN** a manager publishes an update and later adds internal notes or a draft postmortem
- **THEN** readers see only the approved text in stable chronological order

### Requirement: Scheduled maintenance
The system SHALL enforce valid time windows scoped to selected components, display approved announcements and keep raw observations during maintenance. It SHALL suppress new automatic incidents for covered components during the window.

#### Scenario: Boundary and independent outage
- **WHEN** one component is under maintenance and another meets the failure threshold
- **THEN** the second component opens an incident, the first remains monitored and its failure streak restarts at the exclusive window end
