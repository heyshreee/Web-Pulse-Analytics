# Design

## Context

The renderer knows cdn. The daily registry and database seed already include it. The public snapshot has only four targets.

## Goals / Non-Goals

Report script delivery in both feeds. Keep enrollment, alerting, caching and scheduling unchanged. Do not test ingestion.

## Decisions

Reuse the existing identifier and label. Match text/javascript or application/javascript ignoring case and parameters. Reject markup and require the existing tracker marker within the 64 KiB limit. Keep validation local to the independently packaged Node and Edge runtimes and test both with equivalent fixtures.

## Risks / Trade-offs

A marker checks delivery only. A future bundle rename or size increase may require updating both validators.
