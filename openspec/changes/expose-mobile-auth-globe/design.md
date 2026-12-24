# Design

## Context

The current canvas is anchored to the viewport. It cannot respond to a taller form or a wrapping footer.

## Goals / Non-Goals

Keep the horizon visible on phones. Preserve the renderer, shared palette, motion preferences and sign-in logic.

## Decisions

Place the existing decorative layer in normal flow before the footer on phones. Use a bounded height and crop the empty sky. Keep the existing desktop background positioning.

## Risks / Trade-offs

Short screens may require scrolling. Prioritize form usability and verify both WebGL and SVG layouts at narrow widths.
