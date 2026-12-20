# WebPulse deployment architecture

```mermaid
flowchart LR
  Site[Marketing site or local tracker host] -->|tracker.js| Visitor
  Visitor -->|public tracking| API
  V1 -->|session cookie| API
  V2 -->|session cookie| API
  API[Express API] --> Access[Session and project checks]
  API --> Ingest[Origin and event checks]
  Ingest --> DB[PostgREST and PostgreSQL]
  Access --> DB
  Access -->|Cloud| Plans[Plan limits and payment hold]
  Access -->|Community| Policy[Instance limits]
  DB --> Reports[Analytics queries]
  Reports --> API
```

The server selects policy at startup. Both dashboards read public capabilities from `GET /api/v1/meta`. Browser requests go through the API. The dashboards share types and pure helpers while keeping their routes and styles separate.

| Concern | [Cloud](cloud-mode.md) | [Community](self-host-mode.md) |
| --- | --- | --- |
| Data | Shared database with commercial tables | Independent core database |
| Identity | Central account and per-project membership | Instance account and per-project membership |
| Quotas | Plan entitlements and usage | Operational limits, no checkout dependency |
| Runtime | Persistent listener or Vercel Functions | Persistent listener and local Socket.IO |
| Operations | Managed release and cleanup | Operator owns backups, updates and mail |

A project represents a tracked site. Its origins control collection. Membership controls access to reports. Organization analytics aggregates projects. Cloud Settings manages a separate organization directory. Linking a project never changes its access list or billing owner. Distinguish visitor sessions in `sessions` from account sessions in `user_sessions` during audits.

See the [workspace overview](architecture/overview.md), [SDK guide](tracking/sdk-guide.md), [environment reference](environment-variables.md) and [deployment checklist](deployment.md).
