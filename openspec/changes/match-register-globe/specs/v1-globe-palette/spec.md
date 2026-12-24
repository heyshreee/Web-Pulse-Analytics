# Spec Delta

## Purpose

Keep the globe visually consistent when visitors switch between V1 sign-in and registration.

## ADDED Requirements

### Requirement: Registration globe matches login
V1 registration SHALL render the same globe colors as login across viewport sizes and rendering modes.

#### Scenario: Sign-up form
- **WHEN** a visitor opens registration on desktop or mobile
- **THEN** its globe uses the login surface, country outlines, grid and indigo horizon

#### Scenario: Fallback rendering
- **WHEN** WebGL is unavailable
- **THEN** the registration and login pages display the same SVG globe colors
