# Phase 5 · V1 dashboard and Cloud administration

The V1 client reads public capabilities from `GET /api/v1/meta`. Missing or malformed flags keep commercial controls off. Explicit Community mode removes billing navigation, subscription badges and plan limits. Team authorization still comes from the server. Cloud installations on billing hold retain plan comparison and payment history.

## Cloud controls

The authenticated profile reports a derived `platformAdmin` boolean. The raw role and custom limits stay private. Only the stored platform role grants administrative access. Project roles do not qualify. All administration requires Cloud billing enabled, and coupon and offer management additionally require promotions enabled.

| Operation | Endpoint under `/api/v1` |
| --- | --- |
| List or create coupons | `GET` or `POST /admin/coupons` |
| Activate or deactivate a coupon | `PATCH /admin/coupons/:id` |
| List or issue offers | `GET` or `POST /admin/offers` |
| Revoke an active offer | `DELETE /admin/offers/:id` |
| Update account limits | `PATCH /admin/users/:id/limits` |
| List the buyer's active offers | `GET /payment/offers` |
| Claim a complimentary upgrade | `POST /payment/offers/:id/claim` |

The administration page lists the newest 100 records per category. It uses account UUIDs for grants. Blank quota values restore the corresponding plan default. Coupons are deactivated and offers revoked to preserve historical references. The Cloud migration rechecks admin authority and commits the change and minimal audit entry together. Complimentary upgrades require the intended recipient and a higher plan, and do not create a payment. Discounted purchases use the existing preview, reservation and reconciliation paths. A price change stops checkout before the provider dialog opens.

## Deployment and verification

The V1 build accepts `WP_ALLOW_CUSTOM_ORIGINS=true` outside Vercel. Configure HTTPS origins for the API, CDN, marketing site and both dashboards. The V1 content security policy derives connection destinations from the validated API and socket origins. Default Cloud production builds retain strict canonical origin validation.

- Local tests passed for the server (124), V1 (12), shared types (4) and disposable PostgreSQL (39). The database checks include concurrent claims, recipient isolation, attempted downgrade, revoked offers and rollback on audit failure.
- Workspace, environment, syntax, CSS, tracker, type and build checks passed. Migration checks covered 23 files. PostgreSQL executed fresh and upgrade paths locally.
- Both V1 production builds used isolated environment settings. V1 lint reported 12 warnings and no errors. Vite warned about a large Three.js chunk.
- Headless Chrome at 1280 and 390 pixels used locally served build assets and intercepted API responses. Checks covered coupon preview, changed-price rejection, a complimentary claim, coupon creation, non-admin redirection, billing hold and Community settings.
- No hosted PostgREST, external payment processing, live identities or production deployments were tested. Production billing remains disabled.
