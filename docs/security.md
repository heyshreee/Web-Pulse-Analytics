# Deployment security checks

Use synthetic identities and independent local services. Keep hosted checks read-only. Report vulnerabilities using the [private disclosure process](../SECURITY.md).

| Boundary | Local validation |
| --- | --- |
| Identity | Check expired and revoked sessions, password change revocation and failed reset attempts. Reject cookie-authenticated writes missing the required request header. |
| Project access | Compare owner, active viewer, analyst, editor, admin and unrelated sessions. Check API and socket room access again after membership removal. Test attempts to set privileged properties through normal account forms. |
| Storage | Review [RLS and grants](database/rls-policies.md), service-only functions, explicit response columns, typed filters and parameterized queries. Service-role access requires server authorization on every request. |
| Collector | Verify origin enforcement, invalid tracking IDs, payload bounds, duplicate IDs, CORS, rate limits and HTML escaping in reports. Keep secret API keys out of snippets. |
| Integrations | Review webhook target validation at dispatch, private network exclusions and redirect handling. Test invalid signatures, repeated deliveries and mismatched payment amounts in an isolated fixture. |
| Edge | Confirm HTTPS, secure cookies, allowed origins, trusted proxy settings and WebSocket upgrades. Keep database and gateway ports private. |
| Evidence | Inspect bundles for accidental credentials and redact tokens, cookies, identities, raw bodies and secrets from logs and reports. |

Run `npm run test:server` with synthetic test configuration and `npm --workspace=@webpulse/tracker test`. Exercise both editions with [local containers](local-container-acceptance.md). This checklist describes expected validation and does not certify compliance.
