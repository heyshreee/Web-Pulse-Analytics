# Design

## Context

The original Status implementation remains default-off. Customer probes use a database lease and restricted child. The independent platform observer uses local SQLite storage. The owner selected isolated local preview and rehearsal only for Phases 7–9.

## Goals / Non-Goals

Exercise real failure boundaries and provide repeatable operator diagnostics. Keep customer HTTP availability semantics stable. Exclude external writes, live DNS, geographic infrastructure and hosted CI.

## Decisions

- Use disposable PostgreSQL, loopback sinks, existing browser and outage fixtures and an internal Docker network. Unit doubles alone cannot demonstrate recovery. Run network enforcement in an isolated Linux namespace to preserve host policy.
- Add an HTTP mail adapter for the existing provider protocol. Exercise it against a loopback provider. Reuse stable IDs and conservative handling of uncertain outcomes. Rotate encrypted contacts during a write freeze in a single transaction.
- Bind a read-only release checklist to a SHA. Rehearse actual activation in the disposable API rather than shipping a deployment command. Local receipts cannot authorize remote work.
- Add opt-in operator diagnostics as a separate process. Avoid changing customer incident thresholds or exposing arbitrary ports, scripts or credentials. Reuse pinned HTTPS transport for certificate and document checks. Render a bounded document offline in an isolated browser with no secondary requests.
- Collect named regional results per time slot in SQLite, with strict majority, durable transitions and per-integration outbox rows. Separate location runners transfer reports through operator-controlled files. Use protected operator endpoints for chat and on-call integrations.

## Risks / Trade-offs

- A local region simulation cannot predict geography or provider latency. Record those limits.
- Transferring reports requires trusted storage and isolated operator access. Reject old, duplicate and unknown locations.
- A restored database could contain previously accepted jobs. Freeze dispatch until reconciliation.

## Migration Plan

Run isolated gates, prove restore and key rollback, start preview with new features off, enable one eligible cohort and withdraw. Keep customer data and independent reporting available. No new hosted schema or deployment changes.
