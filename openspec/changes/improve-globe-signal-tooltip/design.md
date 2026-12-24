# Design

## Context
NetworkGlobe renders up to 64 signal instances. Its pointer and click handlers separately raycast those spheres, and rotation continues during hover. Live updates can reorder clusters.

## Goals / Non-Goals
Keep hover, tap and click consistent across zoom levels. Preserve the globe palette, touch controls and dashboard data contract.

## Decisions
- Project rendered marker centers through the scene and camera into CSS pixels. Reject points outside the viewport or occluded by the globe using a camera-to-point segment test. A fixed screen tolerance avoids shrinking targets at low zoom. Choose nearest projected distance, then camera depth for ties.
- Share picking across hover, touch and click. Use a 22 px radius for touch and 12 px for mouse. On touch release, ignore drags, cancellation and multiple pointers. Ignore touch leave and dismiss on an outside press. Store the cluster key and screen anchor. Resolve details from current data to survive sorting. Show only common device and path values, stripping query and fragment. Omit identifiers.
- Use the existing rotation controls. Cancel pending resume timers during hover, suppress picking while dragging and clear hover on dismiss, resize or data loss. Prevent a drag from producing a click.
- Measure the themed tooltip, flip below if needed and clamp to panel bounds. Keep pointer events transparent and use the tooltip role.

## Risks / Trade-offs
- Overlapping targets → use deterministic picking and test both near and hidden points.
- Pointer overhead → reuse temporary vectors and update React state only when selection or anchor changes.
