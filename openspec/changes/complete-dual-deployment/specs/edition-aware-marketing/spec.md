# Edition-aware marketing

## Purpose

Visitors can identify their deployment and follow the correct links without being offered unavailable billing features.

## ADDED Requirements

### Requirement: Public links follow deployment origins

Public navigation, portal redirects and installation examples SHALL use the configured dashboard, API and tracker destinations.

#### Scenario: Custom deployment
- **WHEN** a visitor opens the developer guide on a custom deployment
- **THEN** its installation example and dashboard links point to that deployment

### Requirement: Edition and pricing guidance

Pricing and help pages SHALL distinguish self-hosted Community from Managed Cloud and use current Cloud plan information. Promotions SHALL appear only when Cloud, billing and promotion capabilities are enabled.

#### Scenario: Billing held or metadata unavailable
- **WHEN** billing is disabled or the edition cannot be confirmed
- **THEN** public edition guidance stays readable and no promotion or checkout action is offered

#### Scenario: Community pricing
- **WHEN** a Community visitor opens pricing
- **THEN** the page explains self-hosting without presenting Cloud quotas as local limits
