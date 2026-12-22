# Daily WebPulse platform checks

## Why

The current status page checks four public endpoints only when someone visits. A scheduled sample each night gives operators a record even on quiet days and lets visitors see which days were actually checked.

## What Changes

- Schedule one Supabase Edge Function daily at **00:00 India Standard Time** using Supabase Cron. Keep the schedule disabled until a separately approved rollout.
- Record one result per service per India calendar day. Show 90 daily positions per service with a success rate, coverage and accessible details inspired by GitHub Status.
- Keep current health separate from historical samples. Once-daily checks can miss outages between samples and cannot measure downtime duration.
- Notify operators through Resend when a failed check is confirmed and when a later scheduled check passes.
- Require zero additional spend. Leave the feature off if free capacity or plan eligibility cannot be confirmed.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-status` — Add daily observations, public sample history and operator email alerts alongside the existing platform reporting modes.

## Impact

Future work touches Supabase migrations and Edge Functions, the platform view in `packages/status-web`, and reusable parts of `packages/status-worker`. Preserve independent reporting, customer monitoring, consent, billing and deployment holds. No new hosting or GitHub scheduler. This proposal creates planning files only.

Start with the beginner walkthrough in `tasks.md`.
