# Phase 6.5 shared project discovery

The authenticated project list and organization summary use the same service-role RPC. The API derives the account from the session. Each project appears once, newest first, with `isOwner` and `memberRole`. Direct ownership takes precedence. An active viewer, analyst, editor or admin membership grants discovery. A membership row alone cannot confer ownership.

V1 and V2 identify shared projects by UUID and show the member role. For legacy name links, an owned match takes precedence and multiple shared matches return HTTP 409. Shared detail excludes owner preferences and share tokens. Project activity reads and new socket joins check access. Removing membership takes effect on the next request or join. Existing socket connections were not tested for immediate eviction.

V1 excludes shared projects from capacity and billing estimates. Both dashboards keep owner controls out of shared project details. The server requires ownership before deleting a project and relies on database cascades for child rows.

## Database dependency

Existing installations need `supabase/migrations/20261218000008_shared_project_discovery.sql` before the updated API runs. The Community and Cloud bootstrap schemas include the function. An unavailable discovery RPC returns HTTP 503. No hosted migration was run.

## Local verification

- Disposable PostgreSQL covered fresh Community and Cloud databases, the upgrade path, role privileges, duplicate names, revocation and authenticated HTTP access.
- The server suite covered denied deletion, ambiguous names, activity access and failed discovery. Both dashboard suites checked shared navigation.
- Local Chrome with intercepted fixtures at 390 and 1280 pixels opened a shared project alongside an identically named owned project in each dashboard. V1 counted one owned project. V2 showed one delete control. Both detail screens hid sharing and installation controls.
- Workspace, example environment, syntax, migrations, tracker build, CSS, lint, type checks and dashboard builds passed. V1 and V2 still report lint warnings and chunks above 500 kB.

Production billing and deployment holds remain in place. Phase 7 has not started.
