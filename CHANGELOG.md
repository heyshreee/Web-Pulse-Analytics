# Changelog

Product releases and website updates for WebPulse Analytics.

## [1.0.2] - 2026-12-27

### Fixed

- Live and 24H traffic charts now use your device’s local time. A visit at 20:00 appears in the 20:00 hour, including in time zones with half-hour or quarter-hour offsets.
- Traffic momentum keeps the first and latest labels visible across Live, 24H, 7D and 30D. Narrow screens show fewer labels without dropping data points.
- Daily tooltips show the UTC calendar date used for totals, without a misleading midnight timestamp.

### Added

- Check the running version in the dashboard footer, documentation, website footer, public status page and API health response.

## [1.0.1] - 2026-12-27

This patch updates the homepage, public status page and WebPulse branding.

### Added

- Select a sample page view on the [homepage](https://www.webpulseanalytics.tech/) to see its referrer, location, device, ingestion time and HTTP status.
- The website footer now shows the latest public service status. When a recent reading is unavailable, the link reads “System status”.

### Changed

- The homepage pairs an animated solar backdrop with the interactive dashboard demo. The animation respects your device’s reduced motion setting.
- Compare Cloud and Self-Hosted side by side to see who manages hosting, storage, backups and upgrades.
- The [status page](https://status.webpulseanalytics.tech/) shows the last check time and directs you to incident details when there’s an active report.

### Fixed

- Service names and history navigation now fit on narrow phone screens.
- Restored the original rounded WebPulse logo across the website, documentation, dashboard and status page.

## [1.0.0] - 2026-12-24

Initial stable release of WebPulse Analytics.

### Added

- A React and Vite dashboard for real-time visitor counts, traffic sources, page views and geographic activity.
- A Node.js backend with an Express REST API, Socket.IO updates and PostgreSQL persistence through Supabase.
- An open-core deployment model. Run the free self-hosted V1 Community edition with `CLOUD_MODE=false` or enable managed plan enforcement with `CLOUD_MODE=true`.
- A dependency-free `tracker.js` SDK that accepts `trk_` Site IDs and supports automatic site selection with `data-site="auto"`.
- Public status pages, uptime checks, incident history and alerts, including checks for tracker delivery from the CDN.

### Changed

- Consolidated the applications, tracker and shared packages into nine npm workspaces with one lockfile and a common release version.
- Made V1 the supported dashboard and retired the V2 beta workspace.
- Reduced dashboard startup requests by loading an authenticated snapshot and rendering live counts directly.

### Security

- Validated tracking IDs and request hosts before rendering scripts and checked project membership before allowing Socket.IO subscriptions.
- Added DNS checks at webhook delivery time and disabled automatic redirect following.
- Restricted access to monitoring history and database functions. Added approximate locations to password and Google sign-in alerts.

### Fixed

- Corrected share-token regeneration and campaign attribution for visitor sessions.
- Fixed page metrics that displayed invalid numbers when data was missing.
- Made globe tooltips easier to inspect with a mouse and dismiss on touchscreens.

## [0.0.0] — 2026-01-17

### Added
- Initial import of the Web Pulse Analytics monorepo (frontend + backend + supabase).
- See commit history prior to the "Unreleased" section above for earlier work.
