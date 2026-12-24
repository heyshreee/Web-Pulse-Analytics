# Spec Delta

## Purpose

Give V1 visitors a consistent geographic visualization across the preview, login and dashboard.

## ADDED Requirements

### Requirement: Consistent globe colors
The login and dashboard globes SHALL follow the marketing demo palette while retaining existing interactions and data semantics.

#### Scenario: Login horizon
- **WHEN** the login screen renders in WebGL or SVG
- **THEN** the globe uses the demo surface and grid with an indigo horizon and muted boundaries where present

#### Scenario: Dashboard map
- **WHEN** an authenticated user views the dashboard
- **THEN** geographic nodes and paths use the demo indigo accents, land and grid remain distinguishable, and live status indicators retain their original meaning

#### Scenario: Theme switch
- **WHEN** the dashboard switches theme
- **THEN** the globe keeps its indigo accents and uses legible grid and land colors for that theme
