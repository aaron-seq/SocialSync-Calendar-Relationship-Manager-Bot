# Roadmap

What SocialSync is working on, in order. There are no dates: items move up as the ones before them land. Each item links its issue or pull request, where the acceptance criteria live.

## Now: in review or ready to start

| Outcome | Tracked in | Done when |
| --- | --- | --- |
| Personal data stays out of the browser cache, and database access rules are checked in CI | [#14](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/14) (merged into the branch of #13) | Service worker caches only this app's own files and removes the old cache; local row-level-security smoke test passes in CI |
| A leaner repo: no unused code, one home per docs topic, no npm advisories | [#15](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/15) | Lint, typecheck, tests and build pass before and after; npm audit reports 0; before/after metrics in the PR |
| The calendar deletes what it says, forms keep input when a save fails, and each reminder fires once per day | [#16](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/16) (fixes the delete bug and reminder dedupe filed under [#11](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/11); addresses [#12](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/12)) | Delete removes the whole series and checks one row changed; failed saves keep the form open with input; one notification per occurrence per reminder day |
| Log a catch-up in one tap, see who is overdue, and find people by name, email or tag | [#17](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/17) | Logging moves last-contact forward only, with undo and a last-10 timeline; Reach out today shows at most 5; health scores unchanged; search and tags work case-insensitively |
| Take all your data out as one versioned JSON file | [#18](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/18) | Export holds only the signed-in user's contacts, occasions, contact log and drafts, with a format version; a failed read writes no file |
| Live updates keep working while the app is open | [#27](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/27) | One channel per mount; two subscribers on a table don't close each other's channel |
| Deleting a contact needs a confirmation | [#22](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/22) | Confirmation names the contact and what is removed; nothing is deleted until confirmed |
| Every button on the Calendar page does something | [#23](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/23) | Filter narrows by event type and significance, or is removed |
| A failed load says so instead of showing an empty calendar | [#24](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/24) | Calendar and Dashboard show an error with Retry when events fail to load; empty states appear only when there are no events |
| Drafts see the same contact the Contacts page shows | [#19](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/19) | One shared row mapper; channels present and health recomputed in the draft path |
| Docs hold reference material, not delivery logs | [#30](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/30) | Maintainer decision recorded; issue list in one place; all relative links resolve |

## Next: planned after the Now work

| Outcome | Tracked in | Done when |
| --- | --- | --- |
| Mark an approved draft as sent and the catch-up is logged once | [#20](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/20) | Only from Approved; logs exactly once; another user's draft can't be linked; undo works |
| See how old someone turns, and how many days are left right on the Calendar timeline | [#31](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/31) | Turns N when the year is known; timeline countdown reuses the existing days-until helper; right across year end, on the day and for 29 February |
| Leave cleanly: delete all your data | [#21](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/21) | Typed confirmation; one security-invoker function with no user-id parameter, scoped to the caller; zero rows left for the user; other users untouched; local caches cleared |
| Bring contacts in from phone and Google exports without duplicates | [#32](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/32) | Five formats parse; no field overwritten without a choice; re-import creates zero contacts |
| The Groq key never reaches the browser | [#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) | Build holds no provider key; calls without a session refused; per-user daily limit; template fallback works; key rotated |
| Two users on a real Supabase project can't see or change each other's data | [#7](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/7) | User B reads and changes none of user A's rows; signed-out caller sees nothing; results recorded without keys |
| Draft references can only point at the user's own occasions | Filed after the security fix merges | Ownership check on message_queue.event_id; smoke test covers refused and accepted cases |
| Database functions pass the Supabase linter | Filed after the security fix merges | update_updated_at_column has a fixed search_path; updated_at still bumps |
| Only app files are ever cached on the device | [#28](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/28) | Allowlist of navigations, assets, manifest and icons; no-store respected |
| Service worker changes show up in test coverage | [#29](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/29) | sw.js listed in the coverage report with non-zero coverage |
| Recover your account on another device with an email | [#33](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/33) | Email linked to the same user id; second browser sees the same data; taken addresses refused |
| A daily or weekly email digest at your local time | [#34](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/34) | At most 5 due contacts; nothing sent twice; linked email required; one-click unsubscribe |
| The app can be installed from the browser | [#25](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/25) | Built index.html links the manifest; DevTools shows it with no errors |
| Push handler ready for web push | [#26](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/26) | Existing badge icon; non-JSON payloads shown as text; foreign icons ignored |
| Web push reminders, after an iOS delivery check | [#35](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/35) | Spike result recorded; works on desktop Chrome and (if the spike passes) installed iOS; failed subscriptions dropped |
| Occasions in the calendar you already use | [#36](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/36) | Private token link with rotate and revoke; no attendees, organizer or notes; checked in Google, Apple and Outlook |

## Later: waiting on a trigger

| Outcome | Moves up when |
| --- | --- |
| Custom cadence, snooze and don't-track per contact | due chips in use and a formula cadence reported as wrong (for example intimacy 10 every 2 days) |
| Group cadence defaults (for example family monthly) | custom cadence shipped |
| Linked contacts (partner, children) as a field | import shipped and households arrive as separate contacts |
| Drafts that use recent contact notes, off by default | Groq server function (#5) shipped and an opt-in design reviewed |
| Post-occasion prompt and event editing, including one occurrence vs the whole series | Mark as sent shipped, or a reported need to change an occasion without delete-and-recreate |
| CSV and vCard export | import shipped (shares its parser and fixtures) |
| Telegram reminders (spike first) | email digest shipped and users ask for a chat channel |
| Server-side duplicate search | a measured contact list where client-side search is noticeably slow |

## How items get here

A feature joins the roadmap only with public evidence that people need it, such as long-standing requests in comparable projects or reviews of comparable apps. Each feature issue links that evidence. Ideas without it stay out, however appealing.

Suggest something with the feature request form in Issues.
