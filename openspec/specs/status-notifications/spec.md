# status-notifications Specification

## Purpose

Deliver public incident and maintenance updates to consenting subscribers while protecting their contact details.

## Requirements

### Requirement: Consent and cancellation
Email subscriptions SHALL require confirmation using an expiring single-use token scoped to the address and page. Public requests SHALL resist enumeration and abuse. Unsubscribe SHALL use a scoped secure token and suppress pending sends and retries.

#### Scenario: Pending verification
- **WHEN** someone submits a new address or an already registered address
- **THEN** the public response conceals registration state and an unconfirmed address receives no incident mail

#### Scenario: Opt out during retry
- **WHEN** a subscriber unsubscribes after an initial delivery failure
- **THEN** the retry is suppressed and repeated unsubscribe requests remain safe

### Requirement: Reliable dispatch
The system SHALL deliver approved openings, updates, recovery messages and maintenance announcements once per logical event, recipient and channel, record sanitized outcomes, and limit retry attempts. Private updates MUST never be sent.

#### Scenario: Duplicate or failed delivery
- **WHEN** the same event is queued twice and its first send fails transiently
- **THEN** one delivery record tracks the retry and stops at confirmed delivery or the retry cap

#### Scenario: Uncertain provider acknowledgement
- **WHEN** a provider may have accepted a message before a timeout
- **THEN** the dispatcher reconciles the original delivery identity or flags it for review before any repeat send

### Requirement: Webhook integrity
Webhook subscriptions SHALL require verified safe destinations, encrypted signing credentials, signed timestamped deliveries, unique event identifiers and replay protection. Receivers MUST reject invalid, expired or repeated messages before processing.

#### Scenario: Replayed notification
- **WHEN** an accepted signed event is replayed or its payload is changed
- **THEN** verification rejects the request without repeating the event effect
