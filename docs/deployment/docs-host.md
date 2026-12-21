# WebPulse documentation host

The docs hostname shares the marketing build, SPA routes and public assets. The host-specific temporary redirect maps only the docs root to `/docs` on the same host. Both `www` and `docs` serve existing `/docs/…` links. The canonical URL uses the docs hostname.

## Configuration

1. In Vercel, confirm that `docs.webpulseanalytics.tech` belongs to `webpulse-site` with production as its target. Leave the domain redirect field empty.
2. In Namify DNS Records, use a single CNAME named `docs` with automatic TTL. The verified target is `16ffd92aa1cdd8e1.vercel-dns-017.com.`. If rebuilding the binding, check the recommendation with `vercel domains verify docs.webpulseanalytics.tech` before editing DNS. Keep the existing nameservers and other records.
3. Run `npm --workspace=webpulse-marketing run build` and `node scripts/browser-smoke.mjs marketing --docs`. Both CI and the manual deployment workflow check the rendered pages. The prebuilt workflow derives host, headers and SPA fallback from the marketing Vercel configuration.

## Release checks

Record the current ready site ID and tracker hash before promotion. Keep automatic deployments held. After promoting the approved main build, compare the production deployment IDs for apex, www, docs and cdn. Confirm HTTPS succeeds without certificate overrides and check the following in desktop and mobile browsers.

- [Docs root](https://docs.webpulseanalytics.tech/) stays on the docs host and opens the documentation index.
- [Community setup](https://docs.webpulseanalytics.tech/docs/deployment#community) and the [original quick start](https://www.webpulseanalytics.tech/docs/getting-started#quick-start) open their named sections on reload.
- [Installation](https://www.webpulseanalytics.tech/#installation) switches editions and copies one script with the displayed origins. Use a disposable local project for ingestion tests.
- [The tracker](https://cdn.webpulseanalytics.tech/tracker.js) returns JavaScript with the expected hash and cross-origin headers.

If an approved rollback is necessary, restore the previous ready marketing deployment and check the aliases and tracker again. If retiring this host, remove only its CNAME first, wait for DNS caches to expire, then detach the docs alias. Keep the original documentation paths available.
