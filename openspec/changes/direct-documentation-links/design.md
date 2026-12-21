# Design

## Context
The documentation SPA shares marketing assets. Internal route keys also control active sections.

## Goals / Non-Goals
Update navigation, preserve active state and old bookmarks, leave deployment settings and billing intact.

## Decisions
Use the primary URL at navigation boundaries. Keep router patterns and analytics samples separate from user-facing destinations. Exercise rendered links and direct actions.

## Risks / Trade-offs
Absolute navigation can change menu highlighting and same-host handling. Check drawer, keyboard and fragment navigation across hosts.
