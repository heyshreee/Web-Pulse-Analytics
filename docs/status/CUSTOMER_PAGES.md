# Publish a customer status page

Open **Status pages** at `/dashboard/status` in WebPulse V1 or the V2 Beta. Choose your organization first. Status requires an enabled Cloud account, an enabled organization and active membership. V2 also requires Beta access. An owner or admin can make changes. Members and viewers can read page and component summaries. Access to a project alone does not grant access to its organization's status pages.

## Prepare a draft

1. Enter a page name and a unique slug such as `orbit-services`. Use lowercase letters, digits and internal hyphens, up to 63 characters. Select **Create draft**. The address stays unavailable to visitors.
2. In **Appearance**, set the display name, logo initials and color. Use one to three letters or digits, or leave the initials empty to use the first character of the page name. Select **Save appearance**. Logos are generated locally, with contrasting text. Remote images and custom HTML are unsupported.
3. In **Components**, add a customer-facing service, such as Checkout. Set its order and visibility. Lower order numbers come first. Components start private. Set **Public** only for services that visitors should see.
4. Open **Monitors** and select a component. Enter a service URL you control, choose an allowed interval and set the expected response code, timeout and failure and recovery thresholds. Use HTTP or HTTPS without credentials, custom ports, query strings or fragments. Select **Add monitor**.
5. Publish the displayed TXT record at the exact DNS name shown for that host. Keep it present. Select **Refresh verification** to read the worker's latest decision. A pending challenge lasts an hour. **Renew challenge** replaces the TXT value and suspends checks until verified again. Changing the target also requires fresh proof.
6. Check **Recent checks** for response codes, times and failures. A missing result does not establish that the service is healthy or down. If the worker is disabled, verification stays pending until the challenge expires.

## Publish and communicate

Select **Publish**, confirm the visibility change and visit `/p/your-slug` from a signed-out browser. The public page has its own origin. **View public page** is available when the dashboard has that origin configured. Check the service list, timestamps and both themes.

| Item | When visitors can see it |
| --- | --- |
| Branding and page address | The page is published and its organization still has access. |
| Component health and uptime | The component is public. The site shows aggregate results without target URLs, ownership proof or raw checks. |
| Incident or maintenance window | The event is public and **every** affected component is public. Making a previously private component public may also expose associated public events. |
| Update message | The incident is visible and the message was explicitly marked public. |
| Internal notes | Never. Only managers can read them in the dashboard. |

In **Incidents**, enter a title, choose severity, select affected components and choose visibility. Open the incident. Add a public update and a separate internal note as needed. Update visibility defaults to private. Advance from investigating through identified and monitoring to resolved. Automatically detected incidents begin private and can be reviewed under **Edit incident**.

In **Maintenance**, use UTC for both dates. Choose affected components and visibility, then select **Schedule window**. Windows include their start and exclude their end. Checks continue during maintenance. Adjusted uptime excludes covered observations while raw uptime retains them. Overlapping windows count only once.

The public site offers 30, 60 and 90 calendar days of UTC history. Expand **Daily results** for exact values. A dash indicates unavailable coverage. The page warns when observations age beyond two check intervals. Published incidents and active maintenance take precedence over a healthy check.

## Subscribe to incident emails

When notifications are available, an owner or admin can open **Subscribers** and choose **Enable subscriptions**. Publish the page and its affected components. Managers can remove a recipient and cancel queued mail. They cannot confirm an email address on a visitor's behalf.

On the public page, expand **Subscribe to updates**, enter an email address and choose progress updates and maintenance announcements. Openings and recoveries are always included. Select **Email me a confirmation link**. Open the email within 30 minutes and press **Confirm subscription**. The link is single-use. If it expires, request a new email. Repeat signup cannot change an existing subscription.

Publish an incident and check **Notifications** in the Status controls. Only approved public content is eligible. Use the delivery ID to check uncertain results with the provider before marking them delivered or failed. Neither choice sends another message.

To stop delivery, follow **Unsubscribe** in an incident email and confirm. This cancels pending messages and retries. A message already accepted by the provider cannot be recalled. To change preferences, unsubscribe and confirm a new subscription. Allow at least ten minutes from the previous signup request before requesting another confirmation.

## Withdraw or change the address

**Withdraw** returns the page to draft. **Settings** allows a slug change or archive. Changing the slug retires the old address. Archiving withdraws the page and stops monitoring. Each new document request checks current publication access, even when the visitor has a cached copy. Open tabs recheck on return and about once a minute. Withdrawal cannot recall text a visitor has already copied.

For a local exercise with synthetic data, see the [Phase 3 verification guide](PHASE_3.md).
