# Proposal

## Why
The V1 dashboard globe checks for a direct hit on a small moving sphere. Hovering its glow can miss the signal, and the panel can clip the tooltip.

## What Changes
- Let users hover near the nearest visible signal and read its details while rotation pauses.
- Anchor the tooltip to the signal, keep it inside the panel, and dismiss stale details.
- Support tap to inspect and tap again or elsewhere to dismiss. Preserve click selection, drag and zoom.

## Capabilities
### New Capabilities
- `globe-signal-inspection` covers hover targeting and accurate details for visible signals.

### Modified Capabilities

## Impact
V1 NetworkGlobe and its tests only. Reuse dashboard data and existing theme tokens. No API, V2 or dependency changes.
