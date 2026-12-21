# Spec Delta

## Purpose

Offer a stable address for the existing documentation.

## ADDED Requirements

### Requirement: Shared documentation
The site SHALL serve the documentation on docs.webpulseanalytics.tech while preserving existing marketing links.

#### Scenario: Open docs host
- **WHEN** a reader opens the HTTPS root or a documentation deep link
- **THEN** the docs host remains visible and the requested documentation and assets load.

#### Scenario: Existing links
- **WHEN** a reader opens a www /docs URL with a fragment
- **THEN** the existing page and section remain available.

### Requirement: Delivery checks
CI SHALL check the docs routing contract and release verification SHALL cover DNS, TLS and the tracker.

#### Scenario: Regression
- **WHEN** the production build loses the docs entry point
- **THEN** the marketing check fails.
