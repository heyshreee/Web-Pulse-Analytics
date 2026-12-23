# Proposal

## Why

The public snapshot omits tracker delivery. The daily monitor already probes the CDN but its loose media type check can accept a fallback page.

## What Changes

Show Tracker CDN in public snapshots and align both probes on the same script delivery criteria.

## Capabilities

### New Capabilities

### Modified Capabilities

- `platform-status` covers tracker delivery in both monitoring modes.

## Impact

Status Functions, daily Edge Function validation and tests change. Existing daily history and schedules remain intact.
