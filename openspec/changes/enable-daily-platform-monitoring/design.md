# Design

## Context

The public Functions route uses `packages/status-web/src/public-checks.js` for four short-lived checks. Its snapshot-only view deliberately omits history. The signed reader in `platform.js` treats observations as stale after three minutes. The independent worker's journal aggregates UTC totals, and its Resend delivery process expects a persistent runtime. A daily Supabase sample cannot replace these guarantees.

## Goals / Non-Goals

Collect one sample per service per India calendar day, publish 90 days and alert the operator within free limits. Preserve customer pages, signed incident precedence and existing on-demand checks. Exclude continuous availability claims, subscriber delivery, customer-supplied URLs, paid hosting and production activation.

## Decisions

### Schedule and checks

- Confirm the scheduler uses UTC. Use `30 18 * * *` with [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart) and [scheduled Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions). December 31 at 18:30 UTC is January 1 at 00:00 IST. Store UTC instants and derive the unique local date from the scheduled instant in Asia/Kolkata. Reject obsolete or future invocations. Mark unfinished slots overdue after 00:30 IST. Never backfill from a later successful check.
- Use a restricted scheduler identity and dedicated revocable invocation credential. Protect the queue, Vault and function configuration. Never put a privileged database key in a scheduled request. Verify authorization and scheduled time before any work. Acquire a short lease and fence late writers.
- Batch the existing website, dashboard, beta and API health targets plus tracker CDN and canonical docs. Add authentication and database readiness only if dedicated safe checks exist. Reuse existing expected-content tests and bounded public probe logic. No redirects, credentials, arbitrary URLs, sessions or analytics writes. Limit concurrency to four, attempts to three, each to five seconds and total run to a tested free runtime budget. Bound response bytes by target. Preserve unknown on observer faults or inconclusive attempts.

### Data and display

- Audit existing status schemas before adding a forward-only migration. Reuse compatible storage or isolate platform samples with a unique service/date key, observation instant, sanitized outcome, latency, attempt count and maintenance flag. Apply RLS, explicit grants and narrowly scoped operations. No raw bodies. Keep 90 local dates including today. Bound run logs and retain unresolved alert state separately.
- Expose only sanitized aggregates through a bounded, cached server-side read. No direct browser database access. Add a separate daily series to the platform view. Keep signed history and live reporting independent. Preserve the existing fallback when daily history fails. Do not synthesize incidents or overwrite signed state.
- Use 90 uniform day bars with text equivalents, touch and keyboard details, last checked and next scheduled IST time. Display raw passes divided by completed checks and adjusted counts excluding planned maintenance. Coverage equals completed over due checks since enrollment within the window. Separate missing, pending, unknown and pre-enrollment dates. Show no percentage for a zero denominator. Always label these as daily samples.

### Alerts and cost

- Atomically persist the observation, operator alert state and durable outbox entry. Reuse the current outbox where compatible with platform ownership. Key deliveries by service, transition, recipient and channel. Suppress maintenance alerts. Unknown or skipped days leave the previous alert state unchanged.
- Send only from noreply@webpulseanalytics.tech to alerts@webpulseanalytics.tech via Resend. Drain pending operator messages in the daily function with bounded retries and provider idempotency. Reconcile uncertain sends before retry. Record sanitized failures for review. An unsent message may wait until the next daily run.
- A 31-day month with eight targets means 31 scheduled invocations, 248 initial probes, at most 744 attempts and 720 retained daily rows. Allow for retries, email, shared database indexes, logs, cached reads and bandwidth. Check remaining shared usage against [Supabase pricing](https://supabase.com/pricing), [function pricing](https://supabase.com/docs/guides/functions/pricing), [Resend pricing](https://resend.com/pricing) and [Vercel terms](https://vercel.com/legal/terms) before any later activation. Reserve headroom for existing users. Stop before paid usage. Do not assume a commercial site qualifies for Hobby.

## Risks / Trade-offs

A failure and recovery can occur between samples. Detection and recovery alerts can lag a day or longer. Supabase cannot independently report its own complete outage. Preserve independent reporting requirements and show a gap on missed runs. The daily feature makes no promise of continuous monitoring or lifetime free service.

## Migration and rollback

Rehearse on an isolated local fixture with a fake clock and email sink. Keep scheduling, delivery and daily display separately disabled by default. A future approved release requires a verified backup, capacity review and controlled checks before enabling each feature. Roll back by disabling scheduling and dispatch, hiding the daily view and retaining observations for safe reconciliation. Never reset production.
