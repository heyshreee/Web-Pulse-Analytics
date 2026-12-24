# Design

## Context

Login and registration both use AuthShell with EditorialGlobe.

## Goals / Non-Goals

Reuse the login globe in both registration states. Keep the existing controls and layout.

## Decisions

Enable the same useDemoColors option on Register. The shared renderer owns the WebGL and SVG palettes and reduced-motion behavior.

## Risks / Trade-offs

Registration has a taller form. Check screenshots at desktop and phone sizes and compare the underlying globe independently of form height.
