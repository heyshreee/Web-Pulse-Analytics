# Phase 6 · V2 dashboard access

V2 reads `GET /api/v1/meta` on startup. The client waits up to eight seconds, then allows public pages and shows a retry screen on protected pages if the edition cannot be determined. Only an authenticated account with explicit Community mode or a positive Cloud `entitlements.access.v2_beta` flag can mount the project provider, usage requests and dashboard socket.

Community users stay in V2 when opening a billing deep link. Navigation, the command palette, plan badges, notification categories, origin controls and live logs account for deployment mode. Cloud billing history remains readable during a hold. Checkout links and provider invoice actions stay disabled.

The V2 build supports explicit custom HTTPS origins outside Vercel through `WP_ALLOW_CUSTOM_ORIGINS=true`. Installation dialogs and integration examples use the configured API and tracker origins. Missing projects no longer produce a sample tracking ID, and missing unique visitor counts display a dash.

## Local verification

- V2 passed 14 tests, type checking, and both strict Cloud and isolated custom builds. Lint reported four warnings and no errors. Vite flagged the 516.89 kB Three.js chunk.
- Workspace, example environment, syntax, static migration, tracker build and CSS checks passed. The disposable PostgreSQL harness passed 39 checks.
- Local Chrome checks at 390, 768, 769 and 1280 pixels used an intercepted API and disabled external connections. They covered the restricted Cloud screen, unavailable metadata, held Cloud billing, Max live logs, Community navigation, project installation, notification filtering and direct billing links. The keyboard check opened mobile navigation at 768 pixels and verified the desktop control at 769 pixels.
- No hosted database, real provider transaction, remote deployment or live socket delivery was tested. The existing server project list filters by owner. Discovery of projects shared only through membership remains a separate backend gap.

The V1 and V2 source trees remain separate. No schema or production configuration change is part of Phase 6.
