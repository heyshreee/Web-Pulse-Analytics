# Spec Delta

## Purpose
Find the right documentation section from either console or a public article.

## ADDED Requirements

### Requirement: Documentation workspace
Documentation SHALL omit the marketing navbar and expose topic navigation, local search and a language selector.

#### Scenario: Search for an article
- **WHEN** a reader enters a title, heading or text on desktop or mobile
- **THEN** matching links lead to their sections, with keyboard navigation, a no-results message and Escape dismissal.

#### Scenario: Switch language
- **WHEN** a reader changes the language of a guide
- **THEN** the translated article, navigation and search retain the selected section and code samples.

### Requirement: Dashboard access
The signed-in dashboards SHALL provide documentation access on desktop and mobile.

#### Scenario: Open docs
- **WHEN** a user chooses a dashboard help link
- **THEN** the canonical documentation home opens directly and legacy links remain valid.
