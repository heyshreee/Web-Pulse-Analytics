# Design

## Context

See the [audit](../../../../docs/status/IMPLEMENTATION_AUDIT.md) for baseline evidence and the [architecture](../../../../docs/status/ARCHITECTURE.md) for endpoints, permissions, data layout and release checks. The Cloud organization RPCs, privileged database client and separate API runtimes constrain this design. Existing process health cannot establish dependency health.

## Goals / Non-Goals

**Goals**

- Keep independently observable platform health available during complete customer control plane failure.
- Preserve atomic tenant authorization from management through job completion and public projection.
- Make publication reversible and uptime explainable from recorded observations.

**Non-goals**

No Community tenant model, shared dashboard code, auth or billing redesign, new analytics traffic or in-process API scheduler. The initial probe executes a constrained HTTP request. Browser automation, generic TCP checks, standalone TLS expiry and DNS monitoring require later proposals.

## Decisions

1. **Use Cloud organizations as the tenant.** Project membership cannot authorize a page spanning multiple services. Lock the organization, recheck active membership and validate the full parent chain in the transaction. Restrict changes to owners and admins. Preserve independent user surface checks and an organization resource budget.
2. **Use prefixed public tables with restricted grants.** A separate exposed schema would require changing PostgREST configuration. Existing RLS conventions support server-only access. Explicit RPC authorization addresses privileged role bypass. Workers receive narrowly scoped capabilities and never receive the server key.
3. **Use database leases for customer checks.** Request timers disappear across Functions invocations. An additional broker would require coordinating two stores. A transactional slot key, expiring generation and fenced completion keep scheduling, incidents and rollups consistent. Bound concurrency and isolate the outbound executor from database access.
4. **Require host proof and connection-level validation.** URL validation alone cannot guarantee where the transport connects. Use a pinned public destination with verified TLS identity, no redirects, hard time and byte limits and an independent egress policy. Reject uncertain cases.
5. **Separate the two publication paths.** Customer reads revalidate publication before using cached projections, including on old slugs. For WebPulse, an external observer writes to independent storage, with independent operator identity, alerts and a heartbeat watcher. A cached API response alone cannot publish a new outage during a database failure.
6. **Use recorded counts and explicit transitions.** Avoid averages of percentages. Preserve raw and adjusted observations, label missing periods and separate manual incidents from automated recovery. Queue public messages in the same transaction as approved updates. Reconcile uncertain deliveries before retries.

## Risks / Trade-offs

- [Loss of customer API] → Customer pages fail closed when publication cannot be verified. Platform status remains independent.
- [Correlated infrastructure failure] → Prove first-visit rendering, fresh incident publication and operator alerting with all primary services stopped.
- [Data loss on tenant deletion] → Rehearse cascades, cancellation and delayed completions before enabling writes. Preserve history according to an approved retention policy.
- [High check volume] → Load-test backlog, pool pressure, storage and cleanup at each candidate interval. Leave limits unassigned until measured.
- [Trust between subdomains] → Keep customer content inert and reject credential forwarding. Confirm cookie isolation and cache withdrawal before assigning DNS.

## Migration Plan

Phase 0 creates documentation only. Phase 1 first extends the disposable upgrade fixture through Cloud organizations, then adds page, monitor and operational records with policies and tests. Phase 2 adds leases, checks and aggregates. Phase 3 introduces each gated UI separately. Phase 4 provisions an independent reporting path only after infrastructure approval. Phase 5 adds consent and outbox storage before enabling delivery.

Each phase requires its own review and recorded results. Rehearse both fresh and upgraded databases. For rollback, stop the affected writers, hide features and restore known-good versions while retaining additive data. Follow the [separate preview, production and rollback gates](../../../../docs/status/ARCHITECTURE.md#verification-and-release-gates).

## Open Questions

- Which independent hosting, durable storage and alert providers meet the simultaneous outage drill and operational budget?
- Which interval, concurrency, freshness and retention values pass the measured load and cost gates?
- Which DNS operator will approve the new hostname and confirm cookie and certificate isolation?
