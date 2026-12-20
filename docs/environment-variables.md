# Environment reference

Compose interpolates the root environment and passes only configured variables into each service. Direct API development loads `packages/server/.env` outside test mode. Vite exposes browser variables at build time. Never copy the server environment into a frontend. Use `node scripts/check-env.js --mode=example` to check templates without printing deployed values.

| Setting | Purpose |
| --- | --- |
| `CLOUD_MODE`, `WP_MANAGED` | Set both explicitly. Managed origins require Cloud mode. Local Cloud tests can set managed false. |
| `JWT_SECRET` | Required private session secret. Generate a unique high-entropy value. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Private API origin and matching privileged key. The independent Compose override supplies its own gateway and generates the key at startup. |
| `FRONTEND_URL`, `FRONTEND_URLS`, `BACKEND_URL` | Exact browser and API origins. Use comma-separated allowed origins in the plural setting. |
| `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` | Private [Community Compose](self-host-mode.md) database and gateway settings. |
| `SELF_HOSTED_ADMIN_EMAIL`, `SELF_HOSTED_ADMIN_PASSWORD` | Initial private database provisioning only. Remove after initialization. |
| `BILLING_ENABLED`, `BILLING_HOLD` | Keep false and true respectively. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Isolated Cloud payment tests only. Never send secret values to Vite. |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Mail delivery for verification and password reset. |
| `GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID` | Matching client IDs for optional Google login. Keep client secrets server-side. |
| `VITE_API_URL`, `VITE_SOCKET_URL`, `VITE_CDN_URL` | Public API, realtime and tracker origins. Rebuild static clients after changes. |
| `VITE_V1_APP_URL`, `VITE_V2_APP_URL`, `VITE_MARKETING_URL` | Public navigation targets. Set customer-owned origins on independent installations. |

The direct server configuration accepts `AUTH_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL` and `API_URL` as aliases for `JWT_SECRET`, `SUPABASE_SERVICE_KEY`, `FRONTEND_URL` and `BACKEND_URL` respectively. Prefer canonical names for Compose and tooling. Avoid providing both forms.

A raw `DATABASE_URL` or `SUPABASE_ANON_KEY` alone cannot provide the server's PostgREST service access. Configure tracker delivery with `VITE_CDN_URL` and the script's explicit `data-api` attribute. Do not rely on `TRACKER_URL` to route browser traffic. `STRIPE_SECRET_KEY`, `LICENSE_SERVER_URL` and `LICENSE_KEY` are unnecessary for Community operation.
