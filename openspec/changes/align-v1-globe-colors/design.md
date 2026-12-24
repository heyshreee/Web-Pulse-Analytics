# Design

## Context

The reference uses Canvas 2D. V1 uses Three.js and an SVG fallback for login.

## Goals / Non-Goals

Align globe colors and preserve geometry, camera, motion, theme support and data handling. Leave the marketing source and V2 unchanged.

## Decisions

Use V1-local sRGB tokens sampled from DemoGlobe. Apply #111116 to the sphere, #23232c to the grid, #353540 to the rim detail, #52525b to borders and #5e6ad2 and #929ff8 to geographic accents. Keep visible light-mode neutrals.

## Risks / Trade-offs

Transparent layers and custom shaders can darken colors. Verify rendered output and check the fallback separately. Avoid multiplying a colored glow texture by a second tint.
