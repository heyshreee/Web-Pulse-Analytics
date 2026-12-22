## ADDED Requirements

### Requirement: Midnight platform observations

When enabled, WebPulse SHALL schedule one daily run at 00:00 Asia/Kolkata without requiring visitors. Only approved platform endpoints may be checked. Each service SHALL contribute at most one final result per scheduled India calendar date. The system MUST distinguish target failure from an unavailable observer.

#### Scenario: Midnight across years
- **WHEN** the scheduled time is December 31 at 18:30 UTC and no one visits
- **THEN** the run belongs to January 1 in India and preserves the actual observation timestamp

#### Scenario: Retry and duplicate invocation
- **WHEN** a target fails on two attempts and passes on the third and the scheduler repeats the invocation
- **THEN** the service has one passing result for the day and no failure alert

#### Scenario: Missing observation
- **WHEN** a scheduled result remains absent 30 minutes after midnight
- **THEN** the page marks that sample overdue or unavailable and does not infer failure, success or recovery

### Requirement: Ninety-day daily check history

Each enabled service SHALL show 90 consecutive India calendar dates ending today, oldest first, with accessible daily details, observed success rate and coverage. The page MUST explain the daily cadence and MUST NOT equate check results with elapsed uptime or downtime.

#### Scenario: Partial history
- **WHEN** a service has nine passing checks, one confirmed failure and two missing days in twelve scheduled days
- **THEN** the page reports 9/10 passed (90%), coverage of 10/12, two gaps and 78 earlier dates without observations

#### Scenario: No results or maintenance
- **WHEN** a visitor inspects the chart using keyboard, touch or pointer
- **THEN** dates and textual outcomes distinguish maintenance, failures, successful observations and gaps, and the rate is unavailable when no eligible checks exist

#### Scenario: Independent current readings
- **WHEN** a visitor refreshes while the daily store is unavailable
- **THEN** the current reporting mode remains usable, a known signed outage is preserved, history is labeled unavailable or stale and no scheduled result is written

### Requirement: Operator alerts for daily checks

WebPulse SHALL send a Resend alert to the designated operator on the first confirmed failure and one recovery after the next successful scheduled observation. Replays, continued failures, missing samples and visitor refreshes MUST NOT generate duplicate alerts or false recoveries.

#### Scenario: Failure followed by recovery
- **WHEN** three attempts confirm failure, the following day is missing and a later scheduled check passes
- **THEN** one failure and one recovery are queued with observation times and no claim about outage duration

#### Scenario: Delivery interruption
- **WHEN** provider acceptance is uncertain
- **THEN** the original delivery identity is reconciled or flagged for review before another send, and customer recipients are excluded

### Requirement: No additional spending

Daily monitoring SHALL default to disabled and operate only within verified free allocations and applicable provider terms. It MUST NOT purchase resources, enable overages or expose credentials.

#### Scenario: Insufficient capacity
- **WHEN** free capacity cannot be confirmed or an operation would exceed the configured allowance
- **THEN** the affected work stays paused, the reason is visible to operators and missing results remain unobserved
