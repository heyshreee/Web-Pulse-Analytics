# Spec Delta

## Purpose

Help both editions record a first visit.

## ADDED Requirements

### Requirement: Guided installation
The homepage SHALL offer accessible Cloud and Self-Hosted instructions for project creation, installation, domain verification and analytics confirmation.

#### Scenario: Switch deployment
- **WHEN** a visitor chooses Self-Hosted
- **THEN** both script and API destinations use their instance and the guide links to Community setup.

### Requirement: Safe copy
The walkthrough SHALL generate a single data-site script and reject invalid origins and unsafe IDs.

#### Scenario: Copy snippet
- **WHEN** the visitor copies a valid snippet
- **THEN** clipboard text matches the visible markup and the page reports the outcome.
