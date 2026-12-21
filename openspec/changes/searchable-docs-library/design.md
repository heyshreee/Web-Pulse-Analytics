# Design

## Context
The documentation shares a deployment with marketing. Its sidebar and article anchors already have stable IDs.

## Goals / Non-Goals
Organize all articles under topic folders, retain English URLs, keep search in-browser and avoid infrastructure changes.

## Decisions
Use URL language selection, translated article trees with unchanged identifiers, and an index of localized sections. Keep styles scoped to docs.

## Risks / Trade-offs
Test keyboard focus, mobile overflow, translated links, redirects and console access. Use read-only production checks.
