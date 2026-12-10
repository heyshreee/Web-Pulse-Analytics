<!--
  Thanks for contributing to WebPulse Analytics!
  All pull requests must meet these requirements before merging into development or main.
  Please fill out all required sections. Incomplete PRs will be requested for more information.
-->

## Description

<!-- Describe what this change does, why it is needed, and how it solves the problem. -->

## Related Issue

<!--
  Link the tracking issue or task reference.
  Examples:
    Closes #123
    Fixes #456
-->

## Type of Change

- [ ] Bug fix (non-breaking change that fixes an issue)
- [ ] New feature (non-breaking change that adds functionality)
- [ ] Refactor / chore (no functional or API behavior change)
- [ ] Security hardening or vulnerability fix
- [ ] Documentation update
- [ ] CI/CD, Docker, or workspace tooling
- [ ] Dependency update
- [ ] Breaking change (fix or feature causing existing contracts to change)

## Packages Affected

- [ ] `packages/web-v1` (`webpulse-v1` — Stable V1 dashboard)
- [ ] `packages/web-v2` (`webpulse-v2` — Beta V2 dashboard)
- [ ] `packages/marketing` (`webpulse-marketing` — Marketing & docs site)
- [ ] `packages/server` (`@webpulse/server` — Express 5 + Socket.IO API)
- [ ] `packages/tracker` (`@webpulse/tracker` — Browser SDK & server renderer)
- [ ] `shared/types` (`@webpulse/types`)
- [ ] `shared/constants` (`@webpulse/constants`)
- [ ] `shared/utilities` (`@webpulse/utilities`)
- [ ] `supabase/` (Database config, migrations, seed)
- [ ] `docs/` (Documentation)
- [ ] `.github/`, `scripts/`, `docker-compose.yml`, or root config

## Testing Performed

### Automated Verification

- [ ] `node scripts/verify-workspace.js`
- [ ] `node scripts/check-env.js --mode=example`
- [ ] `npm run check:syntax`
- [ ] `npm run check:migrations`
- [ ] `npm --workspace=@webpulse/tracker run build && npm --workspace=@webpulse/tracker test`
- [ ] `npm --workspace=@webpulse/server run lint && npm --workspace=@webpulse/server run typecheck && npm --workspace=@webpulse/server test`
- [ ] `npm run lint` / `npm run typecheck` / `npm test` / `npm run build` across affected workspaces

### Test Output / Manual Verification

```text
<!-- Paste exact commands run and pass/fail counts (redact any secrets or PII). -->
```

## Screenshots

<!-- Attach before/after screenshots or screen recordings for UI changes in web-v1, web-v2, or marketing. -->

## Database Migration Impact

- [ ] No database schema or migration changes
- [ ] Includes additive migration(s) in `supabase/migrations/`
  - [ ] Historical migrations (`20261001*`–`20261130*`) are untouched
  - [ ] `npm run check:migrations` passes (no destructive `DROP TABLE` / `TRUNCATE` / unguarded `DROP COLUMN`)
  - [ ] RLS policies and indexes reviewed; migrations will NOT be auto-applied by CI

## API Compatibility Impact

- [ ] No breaking REST, Socket.IO, or `@webpulse/tracker` contract changes (`/api/v1/*`, `/api/track/*`, `window.tracker`, `data-site="auto"`)
- [ ] API/SDK contract modified or extended (describe compatibility and version impact below)

## Security Impact

- [ ] No `.env` files, secrets, tokens, or real visitor PII committed
- [ ] Server-only secrets are never prefixed with `VITE_` or bundled in frontend packages
- [ ] Auth, CORS, CSRF, origin verification, and rate limits are preserved or strengthened
- [ ] No CI security/dependency/test checks disabled or bypassed (`|| true` / `continue-on-error`)

## Breaking Changes

<!-- Describe any breaking changes, required env updates, or migration steps, or write "None". -->

None.

## Checklist

- [ ] Targets `development` (or `main` only for reviewed production promotions/hotfixes)
- [ ] `web-v1` and `web-v2` isolation preserved
- [ ] Relevant documentation updated (`.env.example`, `docs/`, package `README.md`)
- [ ] Self-reviewed diff and verified `git status` contains no stray artifacts or lockfile bloat
