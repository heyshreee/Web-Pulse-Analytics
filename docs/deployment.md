# Deployment checklist

## Local release candidate

1. Choose [Cloud](cloud-mode.md) or [Community](self-host-mode.md). Validate [configuration](environment-variables.md) and [database prerequisites](database-migrations.md). Verify [recovery](backup-restore.md) on a separate host.
2. Run the [workspace gates](../README.md#10-testing-instructions), then [security checks](security.md). Use sequential builds when memory is scarce.
3. Check the prerequisites and image tags in [the acceptance overlay](../scripts/acceptance/compose.yaml). With matching local images and a local Unix Docker socket run `bash scripts/acceptance/run.sh`. The runner exercises fresh Community, fresh Cloud and upgraded Cloud and removes disposable volumes. Record acceptance and cleanup separately. [Prior evidence](local-container-acceptance.md) does not verify a new revision or the private Compose override.
4. With dependencies installed, run `bash scripts/acceptance/private.sh` against the same local image tags to verify fresh private Compose provisioning, local password recovery, administrator totals and cleanup. This uses the private override and an isolated volume.
5. Using the [local PostgreSQL prerequisites](troubleshooting.md), run `EDITION=community node scripts/test-instance-access.mjs` and `EDITION=cloud node scripts/test-instance-access.mjs`. These tests use synthetic accounts in temporary clusters. They check role removal, legacy profiles and session revocation.
6. Verify both dashboards on desktop and mobile, sign-in and session expiry, authorized project lists, project switching, reports and tracker routing. Test writes only on disposable data. Validate [API connectivity](troubleshooting.md).

## Hosted release

Keep deployment holds active. Obtain explicit authorization before pushing, merging or deploying. Review a feature branch into development and a separate development-to-main PR. Verify CI, security and CodeQL for the exact revision. Record ready deployment IDs, aliases, rollback targets and configuration names. Follow the [release runbook](deployment/dual-release.md) for every schema prerequisite.

Stage the API before dependent clients. Preserve the persistent listener and the Functions entry point. Confirm cleanup ownership without invoking a production job. Verify API health, authenticated reads, V1, Beta, marketing, redirects and the CDN script. Monitor runtime errors and latency. If a gate fails halt promotion and use only authorized rollback targets. Keep billing disabled throughout.
