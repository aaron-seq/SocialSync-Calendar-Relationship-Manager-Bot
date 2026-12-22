# Delivery checkpoint

Reviewed 22 December 2026. Start here to pick the work up again. What is planned and why is in the [roadmap](../../ROADMAP.md); decisions and limits are in the [engineering notes](../engineering-evidence.md).

**Where it stands.** Every defect and feature that can be finished without a hosted service is built. It is in review as a stack of pull requests, and the last one, [#47](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/47), contains the others. Nothing has been merged into the default branch or deployed.

**Merge in order**, from the bottom of the stack up, and retarget the next pull request to the default branch each time. Issues close when their fix reaches the default branch. The contributor's commit from [#38](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/38) is in the stack under its author's name.

**Existing Supabase projects** need `database/migrations/0001` to `0003`, in order, before the new app version. Without 0002 "Mark as sent" shows an error, and without 0003 "Delete all my data" does; neither changes anything.

**Blocked on something outside this repository:**

- A disposable Supabase project: live access checks, server-side Groq key, email sign-in, digest and push.
- Real vCard and CSV exports: contact import.

**To verify a change**, run the checks in [CONTRIBUTING.md](../../CONTRIBUTING.md#before-opening-a-pull-request) and, for dates, the [three time zones](../engineering-evidence.md#recurring-dates).
