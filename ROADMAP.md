# Roadmap

What SocialSync is working on, in order. There are no dates: items move up as the ones before them land. Each item links its issue or pull request, where the acceptance criteria live.

## Now: built and in review

All of this is open as a stack of pull requests that merge in order: [#9](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/9) → [#13](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/13) → [#15](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/15) → [#16](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/16) → [#17](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/17) → [#18](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/18) → [#37](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/37) → [#47](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/47). The last one contains the others and was tested as a whole. An issue closes when its fix reaches the default branch.

| Outcome | Tracked in | Done when |
| --- | --- | --- |
| Drafts follow the review policy, and stale queue actions are refused | [#4](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/4) · [#42](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/42) | Templates and unusable model replies always need review; a draft changed elsewhere is not approved unseen |
| Occasions show on the right day and the app works without browser notifications | [#8](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/8) · [#10](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/10) | Recurrence checked in three time zones; reminders never crash a page |
| Losing the network never costs you your account | [#39](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/39) | A failed sign-in refresh keeps the saved account; a new one is created only on a first run or by choice |
| Pages say when loading failed instead of looking empty or healthy | [#24](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/24) · [#40](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/40) | Every page shows the error with Retry; empty states appear only after a successful load |
| The calendar does what its buttons say | [#11](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/11) · [#23](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/23) · [#31](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/31) | Delete covers the series and checks the write; the filter works; the timeline counts days and shows ages |
| Forms keep your input, and cleared fields stay cleared | [#12](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/12) | Failed saves keep the form open; blanked fields are saved as empty |
| Log a catch-up in one tap and see who is overdue | [#17](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/17) · [#41](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/41) | Undo and delete always leave the right last-contact date |
| Record an approved message you sent yourself | [#20](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/20) · [#19](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/19) | Only from Approved; logs exactly once; undo works; drafts see the same contact as the Contacts page |
| Take your data out, or delete all of it | [#18](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/18) · [#44](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/44) · [#21](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/21) | The export holds every table you own and misses no row; deleting needs a typed phrase and touches nobody else |
| Deleting a contact asks first | [#22](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/22) | The question names the contact and what goes with it |
| Contacts and the calendar work on a phone | [#45](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/45) | Names are readable at 390 px; every row's Delete can be clicked on a desktop; checked in Chrome |
| The app installs from the browser and opens offline | [#25](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/25) · [#38](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/38) · [#26](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/26) · [#28](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/28) · [#29](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/29) | The manifest is linked; only app files are cached; the service worker is tested |
| Live updates keep working while the app is open | [#27](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/27) | One channel per use; two lists on one table don't close each other's channel |
| Loosening an access rule fails CI | [#43](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/43) | The local database test catches a loosened write policy on every table |
| A lean repo with no known npm advisories | [#15](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/15) · [#6](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/6) · [#30](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/30) | npm audit reports 0; docs hold reference material, not delivery logs |

## Next: planned

| Outcome | Tracked in | Done when | Waiting on |
| --- | --- | --- | --- |
| Two users on a real Supabase project can't see or change each other's data | [#7](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/7) | User B reads and changes none of user A's rows; a signed-out caller sees nothing; results recorded without keys | A disposable Supabase project |
| The Groq key never reaches the browser | [#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) | The build holds no provider key; calls without a session refused; a daily limit per user; the template fallback works; the key is rotated | The project above |
| Bring contacts in from phone and Google exports without duplicates | [#32](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/32) | Five formats parse; no field overwritten without a choice; importing again creates nothing | Real export files to test with |
| Recover your account on another device with an email | [#33](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/33) | The email links to the same user id; a second browser sees the same data; taken addresses refused | The project above, with email set up |
| A daily or weekly email digest at your local time | [#34](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/34) | At most 5 due contacts; nothing sent twice; a linked email required; one-click unsubscribe | [#33](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/33) |
| Web push reminders | [#35](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/35) | An iOS delivery check comes first; then desktop Chrome and, if the check passes, installed iOS | A hosted build |
| Occasions in the calendar you already use | [#36](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/36) | A private link you can rotate and revoke; no attendees, organizer or notes; checked in Google, Apple and Outlook | A hosted function |
| Dialogs, menus and details meet keyboard and contrast basics | [#46](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/46) | Each box in the issue is checked | Nothing: good first issues |

## Later: waiting on a trigger

| Outcome | Moves up when |
| --- | --- |
| Custom cadence, snooze and don't-track per contact | due chips in use and a formula cadence reported as wrong (for example intimacy 10 every 2 days) |
| Group cadence defaults (for example family monthly) | custom cadence shipped |
| Linked contacts (partner, children) as a field | import shipped and households arrive as separate contacts |
| Drafts that use recent contact notes, off by default | Groq server function (#5) shipped and an opt-in design reviewed |
| Post-occasion prompt and event editing, including one occurrence vs the whole series | Mark as sent merged, or a reported need to change an occasion without delete-and-recreate |
| CSV and vCard export | import shipped (shares its parser and fixtures) |
| Telegram reminders (spike first) | email digest shipped and users ask for a chat channel |
| Server-side duplicate search | a measured contact list where client-side search is noticeably slow |

## How items get here

A feature joins the roadmap only with public evidence that people need it, such as long-standing requests in comparable projects or reviews of comparable apps. Each feature issue links that evidence. Ideas without it stay out, however appealing.

Suggest something with the feature request form in Issues.
