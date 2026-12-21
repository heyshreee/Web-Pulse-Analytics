# WebPulse documentation host

The docs hostname shares the marketing build, SPA routes and public assets. The canonical index is https://www.docs.webpulseanalytics.tech/. The shorter docs hostname root and the marketing /docs index redirect there temporarily. Existing /docs/… articles retain their paths and anchors on both hosts.

## Configuration

1. In Vercel, confirm that both `docs.webpulseanalytics.tech` and `www.docs.webpulseanalytics.tech` belong to `webpulse-site` with production as its target. Leave the domain redirect field empty.
2. In Namify DNS Records, use one CNAME each for `docs` and `www.docs` with automatic TTL. The verified target is `16ffd92aa1cdd8e1.vercel-dns-017.com.`. If rebuilding the binding, check the recommendation with `vercel domains verify docs.webpulseanalytics.tech` before editing DNS. Keep the existing nameservers and other records.
3. Run `npm --workspace=webpulse-marketing run build` and `node scripts/browser-smoke.mjs marketing --docs`. Both CI and the manual deployment workflow check the rendered pages. The prebuilt workflow derives host, headers and SPA fallback from the marketing Vercel configuration.

## Release checks

Record the current ready site ID and tracker hash before promotion. Keep automatic deployments held. After promoting the approved main build, compare the production deployment IDs for apex, www, docs, www.docs and cdn. Confirm HTTPS succeeds without certificate overrides and check the following in desktop and mobile browsers.

- [Docs root](https://docs.webpulseanalytics.tech/) redirects to [the documentation index](https://www.docs.webpulseanalytics.tech/). Verify valid TLS on both hostnames before promotion.
- [Community setup](https://docs.webpulseanalytics.tech/docs/deployment#community) and the [original quick start](https://www.webpulseanalytics.tech/docs/getting-started#quick-start) open their named sections on reload.
- [Installation](https://www.webpulseanalytics.tech/#installation) switches editions and copies one script with the displayed origins. Use a disposable local project for ingestion tests.
- [The tracker](https://cdn.webpulseanalytics.tech/tracker.js) returns JavaScript with the expected hash and cross-origin headers.

If an approved rollback is necessary, restore the previous ready marketing deployment and check the aliases and tracker again. If retiring this host, remove only its CNAME first, wait for DNS caches to expire, then detach the docs alias. Keep the original documentation paths available.
