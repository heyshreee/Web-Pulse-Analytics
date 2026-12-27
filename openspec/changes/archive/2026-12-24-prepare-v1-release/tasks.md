## 1. Verify the baseline

- [x] 1.1 Refresh origin refs and check release/v1.0.0 in the separate worktree against development. Confirm clean status, compare main, and check local tags, remote tags and GitHub releases for prior publication. Preserve any published history.
- [x] 1.2 Recheck all ten manifests, VERSION, lockfile root and workspace entries, tracker source and generated header, both health routes and example environment files. Report any actual credentials without printing values.
- [x] 1.3 Repeat npm ci on a host with sufficient memory. Reproduce or clear the Vite React Router parse error. Run npm run build, lint, typecheck and test sequentially with isolated server fixtures. Record results and stop on failure.

## 2. Prepare the release record

- [x] 2.1 Consolidate the draft notes into one dated 1.0.0 entry using Added, Changed, Security and Fixed. Verify React/Vite, Express REST and Socket.IO, PostgreSQL/Supabase, open-core CLOUD_MODE and free self-hosted V1, trk_ IDs, data-site="auto", live telemetry and uptime monitoring against source and history.
- [x] 2.2 Verify the single heading and unchanged runtime files. Run node scripts/verify-workspace.js, node scripts/check-env.js --mode=example, npm run check:syntax, npm run check:migrations and npm --workspace=@webpulse/tracker run build.
- [x] 2.3 Stage only reviewed release files, inspect git diff --cached and run git diff --cached --check. Commit with chore(release): prepare v1.0.0 and verify the committed tree.

## 3. Release controls

- [x] 3.1 With explicit approval, push the branch for review into development, then open the development to main release PR. Keep deployment holds in place. Verify CI, security and CodeQL on the exact release revision and obtain approval for merges.
- [x] 3.2 Recheck tag availability and annotate the verified main release commit with v1.0.0 and message "WebPulse Analytics v1.0.0 - Initial stable release". Verify the tag object, message and peeled SHA. Never replace a tag.
- [x] 3.3 With explicit approval for the tag push, push only refs/tags/v1.0.0 and verify its remote target, draft release and three archives. Keep deployment holds active.
- [x] 3.4 Publish the verified stable release with the updated README and confirm its public tag, notes and download assets.
