# Delivery checkpoint

Reviewed 23 December 2026. Start here to pick the work up again. What is planned and why is in the [roadmap](../../ROADMAP.md); decisions and limits are in the [engineering notes](../engineering-evidence.md).

**Where it stands.** The planned features that need no hosted service are merged into the default branch, last through [#47](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/47). Smaller fixes are open as [good first issues](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). Nothing has been deployed.

**Existing Supabase projects** need `database/migrations/0001` to `0003`, in order, before the new app version. Without 0002 "Mark as sent" shows an error, and without 0003 "Delete all my data" does; neither changes anything.

**Blocked on something outside this repository:**

- A disposable Supabase project: live access checks, server-side Groq key, email sign-in, digest and push.
- Real vCard and CSV exports: contact import.

**To verify a change**, run the checks in [CONTRIBUTING.md](../../CONTRIBUTING.md#before-opening-a-pull-request) and, for dates, the [three time zones](../engineering-evidence.md#recurring-dates).
