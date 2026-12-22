# Design

## Context
The platform route can serve a public snapshot or signed reports. Customer pages share the renderer.

## Goals / Non-Goals
Make the public overview easy to scan at desktop and phone widths. Leave the customer experience and monitoring infrastructure unchanged.

## Decisions
Select platform layout at the server route. Use local artwork, a centered mark, text and icons for severity, two columns collapsing to one, and existing report rendering. Keep timestamps in UTC and show only real observations. Link from Product in the marketing footer.

## Risks / Trade-offs
The current snapshot lacks daily samples. Explain coverage instead of filling a chart with simulated measurements. Test stale, degraded and healthy views and keyboard navigation.
