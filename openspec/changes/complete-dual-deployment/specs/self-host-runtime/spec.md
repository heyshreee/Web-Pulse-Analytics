# Self-host runtime

## Purpose

Operators can run WebPulse on their own domains while retaining the standard Cloud origin checks.

## ADDED Requirements

### Requirement: Deployment isolation

The self-host configuration SHALL support local Redis and an optional reverse proxy. Frontend builds SHALL reject server secrets and require explicit opt-in for custom production origins.

#### Scenario: Strict build
- **WHEN** a custom production API origin is supplied without the custom origin opt-in
- **THEN** frontend validation fails

#### Scenario: Local Community services
- **WHEN** a Community operator starts the documented proxy profile with local services
- **THEN** the configured dashboard can reach the local API without Cloud billing credentials

### Requirement: Tracker routing

The tracker SHALL honor explicit bootstrap or data-api configuration and derive a self-hosted destination from the script origin when no explicit destination is supplied. It SHALL preserve queued calls and automatic site detection.

#### Scenario: Self-hosted script
- **WHEN** a site loads the tracker from a custom origin without an API override
- **THEN** queued events go to the self-hosted destination and never to the managed Cloud API

### Requirement: Distributed project activity

API instances SHALL deliver project activity only to owners and active memberships. Removal SHALL evict the membership room across instances.

#### Scenario: Removal on another instance
- **WHEN** a member connects to one API and the owner removes the member on another
- **THEN** the membership room becomes empty, subsequent project activity is withheld and rejoining is denied

### Requirement: Server-only database access

The installation SHALL restrict identity, session, membership, invitation and key tables and protected RPCs to server access for application roles. Cloud SHALL also restrict payment and promotion operations.

#### Scenario: Upgrade from broad grants
- **WHEN** the upgrade completes on an installation with inherited browser grants
- **THEN** anonymous and authenticated roles lack direct access to protected objects while the server role can perform required operations
