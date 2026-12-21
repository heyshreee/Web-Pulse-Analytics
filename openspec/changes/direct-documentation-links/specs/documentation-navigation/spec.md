# Spec Delta

## Purpose
Readers can reach public documentation directly from marketing and both dashboard versions.

## ADDED Requirements

### Requirement: Direct documentation links
WebPulse SHALL use the primary documentation origin for all user-facing documentation navigation.

#### Scenario: Open the index
- **WHEN** a reader selects Docs from a marketing, authentication or dashboard control
- **THEN** the destination is https://www.docs.webpulseanalytics.tech/ without a marketing hop.

#### Scenario: Read an article
- **WHEN** a reader selects a guide or section
- **THEN** the primary origin retains the article path, query and fragment.

### Requirement: Legacy navigation
WebPulse SHALL keep existing documentation bookmarks usable.

#### Scenario: Existing link
- **WHEN** a reader follows a previous documentation URL
- **THEN** the index or corresponding article opens without a redirect loop.
