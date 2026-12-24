## Why

The initial stable release needs a single dated record. The changelog currently lists 1.0.0 under November 22 and describes a superseded workspace layout under Unreleased. No local or origin v1.0.0 tag appeared during the audit.

## What Changes

- Consolidate both sections under `## [1.0.0] - 2026-12-24`. Preserve the earlier import history and an empty Unreleased section.
- Verify VERSION, the root and nine workspace manifests, lockfile entries and tracker SDK against 1.0.0. Keep matching files unchanged.
- Gate the release commit and immutable annotated tag on successful verification and the repository release process.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Release metadata only.

## Impact

Only CHANGELOG.md is expected to need a commit. Both health routes omit version information and retain their current JSON shape. No runtime, dependency, schema, styling or deployment changes. A tag push triggers a GitHub draft release with build archives.
