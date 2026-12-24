# Changelog

All notable changes to WebPulse Analytics are documented here. This project follows [Semantic Versioning](https://semver.org/).

The format is inspired by [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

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
