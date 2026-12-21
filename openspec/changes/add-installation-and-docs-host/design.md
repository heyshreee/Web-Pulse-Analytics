# Design

## Context

The marketing SPA already owns /docs, a tracker distribution and the deployment guides. The tracker accepts data-site and data-api and automatically sends a page view.

## Goals / Non-Goals

Preserve all existing links and the monochrome layout. No new console, database, billing or tracker deployment.

## Decisions

Use a separate step selector and a read-only copyable preview. Keep inputs in memory. Use validated public tracking IDs, HTTPS origins or loopback HTTP, and explicit self-hosted destinations. A blank ID produces an explained template. Never execute user input.

Serve docs from the existing webpulse-site SPA. Map the docs hostname root to its documentation route, preserving queries and fragments. Retain existing /docs paths and share the same assets. Use an additive alias and CNAME, with no changes to nameservers or other records.

## Risks / Trade-offs

DNS and TLS can propagate separately. Keep original links usable throughout. Avoid directing Community traffic to Cloud. Test copied markup locally and keep hosted checks read-only.

## Migration Plan

Validate locally and through CI, then stage and promote the site. Verify DNS, TLS, root and deep links. To revert, restore the previous site and remove only the newly added docs binding and record.
