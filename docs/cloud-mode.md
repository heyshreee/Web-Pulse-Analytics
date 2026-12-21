# Cloud mode

[Check Cloud and Community locally and on deployed hosts](manual-testing.md).

Use an isolated development database to exercise Cloud policy. Start with [the Cloud baseline](database-migrations.md), or use the [disposable development API](troubleshooting.md) with `EDITION=cloud`. For a persistent test API use a private server environment with the following flags and [local service credentials](environment-variables.md).

```dotenv
CLOUD_MODE=true
WP_MANAGED=false
WP_ENVIRONMENT=development
BILLING_ENABLED=false
BILLING_HOLD=true
```

1. Run `npm run dev:server` and verify `GET /api/v1/meta`. Expect Cloud, subscription limits and project limits enabled. Billing and promotions should be disabled.
2. Sign in to V1 with a synthetic account. Create a project and verify usage against [the plan definitions](../shared/constants/). Nano, Lite, Pro, Max and Enterprise are distinct tiers. Test V2 access with eligible and ineligible accounts.
3. In a separate session verify an unrelated account cannot see the project. Invite an eligible member, verify the role's permitted actions, revoke membership and repeat the access check. Verify organization analytics and the project switcher no longer include the project for that member.
4. Check that the same event identifier submitted twice to the local collector counts once. Compare project totals with the monthly usage ledger before and after restart.

## Commercial controls

The [deployment parser](../packages/server/src/config/deployment.js) enforces a source-level production billing hold independent of environment flags. Cloud limits continue to apply while checkout is held. Use only synthetic orders or isolated Razorpay test keys. Verify quote ownership, amounts, order binding, webhook signatures and replay before considering activation. Require a separately reviewed source change, provider configuration review, ledger reconciliation and explicit billing authorization. Never test real charges as a release smoke check.

## Organization management

After the separately approved Cloud migration `20261220180000_cloud_organizations.sql`, open Settings → Organizations in either authorized dashboard. Create an organization or select an existing one. The owner can rename or delete the organization, link or unlink owned projects and manage roles. Invite an existing verified account by email. The recipient accepts or declines in the same settings screen.

Administrators can manage members and viewers. Only owners can appoint administrators. Pending users see their own invitation. Active users can leave unless they are the owner. Removing a member revokes directory access. Deleting an organization removes its links and directory memberships, leaving the projects intact.

The directory does not confer project permissions. Manage project access on each project separately. The organization selector scopes directory management. Existing account analytics and usage retain their project and ownership boundaries. Community returns 403 for organization routes. A missing Cloud migration returns 503 without falling back to another account.
