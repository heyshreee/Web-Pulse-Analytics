# Security Policy

We take the security of WebPulse Analytics and its users seriously. Thank you for helping keep the project and its users safe.

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

Report privately using one of these channels:

1. **GitHub Private Vulnerability Reporting** (preferred):
   [Report a vulnerability](https://github.com/heyshreee/Web-Pulse-Analytics/security/advisories/new)
2. If you cannot use the link above, contact the maintainer [`@heyshreee`](https://github.com/heyshreee) privately and ask for a secure channel.

### What to Include

- A description of the issue and its impact
- Affected workspace package (`packages/*` / `shared/*`) and, if possible, the affected version or commit SHA
- Step-by-step reproduction or a minimal proof of concept
- Any preconditions required to exploit it

Do **not** include real visitor data, credentials, `.env` contents, or other users' private information.

### What to Expect

- **Acknowledgement** within 3 business days
- An initial assessment and severity estimate within 7 business days
- Updates as we investigate and coordination on disclosure timing
- Credit in the release notes if desired

Please give us reasonable time to release a fix before public disclosure.

---

## Supported Versions

Security fixes target the latest stable release on `main` and are actively integrated on `development`:

| Branch / Track | Supported | Status & Description |
| :--- | :---: | :--- |
| `main` (`v1.0.0` / Latest release) | ✅ | Stable production release (`packages/web-v1`, `packages/marketing`, `packages/server`) |
| `development` | ✅ | Active monorepo integration branch (`packages/*`, `shared/*`) |
| `beta` | ℹ️ | Planned / pre-configured staging track for `packages/web-v2` Beta Observatory |
| Historical untagged commits | ❌ | Not supported; upgrade to `main` |

> [!NOTE]
> There are no independent `v1` or `v2` git branches. V1 (`packages/web-v1`) and V2 (`packages/web-v2`) coexist as isolated npm workspace packages in the monorepo.

---

## How Fixes Are Handled

1. Confirm the report and assign severity.
2. Develop the fix privately and verify with regression tests across affected workspaces.
3. Publish a patched release and advisory, crediting the reporter unless anonymity is requested.

---

## Hardening Already in Place

- **Authentication & Revocable Sessions:** `HttpOnly` JWTs (`SameSite=Lax`, `Secure` in production, optional `COOKIE_DOMAIN`) with `purpose` claim enforcement and server-side revocation in `public.user_sessions` (`jti`).
- **CSRF & Origin Allowlisting:** `X-Requested-With` enforcement on cookie-authenticated non-GET `/api/v1/*` routes; explicit `apiCors` + Socket.IO `allowRequest` origin allowlist (`403 CORS_ORIGIN_DENIED`).
- **Tracking & SDK XSS Protection:** `@webpulse/tracker` strict `isValidTrackingId` validation, `safeJsonLiteral` escaping, `resolveTrackerApiBaseUrl` host allowlist, isolated non-credentialed `trackingCors`, exact verified `project_origins`, and `STRICT_ORIGIN_VERIFICATION` support.
- **Rate Limiting & SSRF Defense:** Account, credential, verification, plan RPM, and per-project token-bucket ingestion rate limits honoring `req.ip`; delivery-time DNS SSRF validation (`assertSafeWebhookTarget`) on webhooks.
- **Database Isolation:** Row Level Security (`RLS`) enabled on all 30 `public.*` tables in Supabase; `SUPABASE_SERVICE_KEY` strictly server-side in `packages/server`.
- **Automated Static & Secret Scanning:** CodeQL, Gitleaks (`.gitleaks.toml`), `npm audit`, Dependency Review, and `scripts/check-env.js` leak guards.

See [docs/security/security-audit.md](docs/security/security-audit.md) for the complete 16-area security posture, fixed controls, and remaining operational risks.

---

## Repository Security Features

Maintainers should keep enabled in GitHub repository settings:

- **Private vulnerability reporting**
- **Dependabot alerts** and **Dependabot security updates**
- **Secret scanning** and **push protection**
